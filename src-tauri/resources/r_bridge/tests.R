# Thesis Studio: rank tests, tests for the same people measured several times, and tests for
# categories. Read by analyze_data.R, which defines put(), note(), fail() and the other helpers,
# and describes the contract with the app.
#
# Differences are always the first column minus the second. When a table has two p-values for one
# question, which one leads depends on the size of the sample or on the expected counts, never on
# the p-values.

# Exact p-values are calculated up to this many people; beyond it the usual approximation is good.
EXACT_LIMIT <- 50L
SIMULATION_SEED <- 20251225L
SIMULATIONS <- 100000L

# Averages that are equal on paper differ in the 16th digit and would lose their tie.
on_paper <- function(x) signif(x, 12L)

# Differences for ranking: 4.4 - 4.2 and 2.2 - 2.0 must tie, and 0.3 - (0.1 + 0.2) must be 0.
# Averages use the plain difference, which is more exact.
differences <- function(a, b) {
  scale <- max(abs(c(a, b)))
  if (scale == 0) return(a - b)
  # Coarser than on_paper(). The columns must not be rounded before this: two roundings can
  # break a tie that one keeps.
  round((a - b) / scale, 10L) * scale
}

# Everyone changed by the same amount, apart from rounding, so there is no spread to test against.
no_spread <- function(d, a) sd(d) <= 1e-10 * max(abs(c(a, d)))

tie_sum <- function(ranks) sum(vapply(split(ranks, ranks), function(t) length(t)^3 - length(t), 0))
# To both sides, unless the person chose one.
chance_of <- function(z) SIDES * pnorm(-abs(z))
# SPSS adjusts pairs this way. Holm is shown beside it, because it is never less able to find a difference.
bonferroni <- function(p) pmin(1, p * length(p))
quartile <- function(x, p) quantile(x, p, type = 6)[[1L]]

# P(the rank sum of m people is at least this far from its mean), over every way to pick m of them.
# Ranks with ties are halves, so sums are counted in half steps.
exact_rank_sum <- function(ranks, m, observed) {
  r <- as.integer(round(2 * ranks))
  size <- sum(r)
  ways <- matrix(0, m + 1L, size + 1L)
  ways[1L, 1L] <- 1
  for (x in r) {
    for (j in seq(m, 1L)) {
      to <- seq(x + 1L, size + 1L)
      ways[j + 1L, to] <- ways[j + 1L, to] + ways[j, to - x]
    }
  }
  middle <- m * mean(r)
  above <- 2 * observed - middle
  sums <- seq(0, size) - middle
  far <- if (SIDES == 2L) abs(sums) >= abs(above) - 1e-6 else sums * sign(above) >= abs(above) - 1e-6
  min(1, sum(ways[m + 1L, far]) / sum(ways[m + 1L, ]))
}

# The same for the sum of the positive ranks, over every choice of signs.
exact_signed_rank <- function(ranks, observed) {
  r <- as.integer(round(2 * ranks))
  size <- sum(r)
  ways <- c(1, numeric(size))
  for (x in r) {
    to <- seq(x + 1L, size + 1L)
    ways[to] <- ways[to] + ways[to - x]
  }
  above <- 2 * observed - size / 2
  sums <- seq(0, size) - size / 2
  far <- if (SIDES == 2L) abs(sums) >= abs(above) - 1e-6 else sums * sign(above) >= abs(above) - 1e-6
  min(1, sum(ways[far]) / sum(ways))
}

# The 95% intervals of the effect sizes. How often each holds the truth was counted on made-up answers, also answers
# from 1 to 5 with many ties; docs/VERIFICATION-MATRIX.md has the shares.

# Partial eta squared, from the noncentral F distribution. The value itself is never outside. Groups can be more alike
# than chance makes them even where nothing differs. The rule then ends at [0, 0], which would read as proof of no
# difference, so there is no interval.
partial_eta_ci <- function(f, df1, df2) {
  ci <- eta_squared_ci(f, df1, df2, df1 + df2 + 1)
  if (ci[[2L]] %in% 0) return(c(NA_real_, NA_real_))
  c(ci[[1L]], max(ci[[2L]], f * df1 / (f * df1 + df2)))
}

# Wilson's interval for a share p whose estimate has the variance v; q is how many standard errors to go.
share_ci <- function(p, v, q) {
  m <- q^2 * v / (p * (1 - p))
  c(-1, 1) * sqrt(m * p * (1 - p) + m^2 / 4) / (1 + m) + (p + m / 2) / (1 + m)
}

# The rank-biserial correlation of two groups: twice the chance that someone of the first is above someone of the
# second, minus 1. The spread of that chance is Brunner and Munzel's, so the groups may differ in spread.
rank_biserial_ci <- function(x, y) {
  m <- length(x)
  n <- length(y)
  ranks <- rank(c(x, y))
  first <- (ranks[seq_len(m)] - rank(x)) / n
  second <- (ranks[m + seq_len(n)] - rank(y)) / m
  p <- mean(first)
  a <- var(first) / m
  b <- var(second) / n
  if (p > 1e-12 && p < 1 - 1e-12 && a + b > 0) return(2 * share_ci(p, a + b, qt(ENDS[[2L]], (a + b)^2 / (a^2 / (m - 1) + b^2 / (n - 1)))) - 1)
  # Nobody of one group is above anybody of the other, so the answers show no spread. Newcombe's fifth method
  # takes it from the size of the chance.
  far <- max(p, 1 - p)
  away <- function(t) (far - t)^2 - qnorm(ENDS[[2L]])^2 * t * (1 - t) * (1 + ((m + n) / 2 - 1) * ((1 - t) / (2 - t) + t / (1 + t))) / (m * n)
  low <- 2 * uniroot(away, c(0, 1 - 1e-9), tol = 1e-12)$root - 1
  if (p > 0.5) c(low, 1) else c(-1, -low)
}

# The same for two answers of the same people: how much it moves when one person is left out.
matched_ranks_ci <- function(moved) {
  n <- length(moved)
  size <- on_paper(abs(moved))
  ranks <- rank(size)
  signed <- sign(moved) * ranks
  p <- (sum(signed) / sum(ranks) + 1) / 2
  if (p < 1e-12 || p > 1 - 1e-12) {
    # Everyone moved the same way.
    low <- 2 * ENDS[[1L]]^(1 / n) - 1
    return(if (p > 0.5) c(low, 1) else c(-1, -low))
  }
  # Without one person, the ranks above that person's fall by 1 and equal ones by a half.
  by_size <- vapply(split(sign(moved), size), sum, 0)
  at <- match(ranks, sort(unique(ranks)))
  above <- sum(by_size) - cumsum(by_size)
  without <- (sum(signed) - signed - above[at] - (by_size[at] - sign(moved)) / 2) / (n * (n - 1) / 2)
  2 * share_ci(p, (n - 1) / n * sum((without - mean(without))^2) / 4, qt(ENDS[[2L]], n - 1)) - 1
}

# Kendall's W: the wider of two intervals. The one of partial eta squared, on the ranks, is right for a weak order;
# for a strong order it is too narrow, and what leaving out one person changes is right.
kendall_w_ci <- function(ranks, w) {
  n <- nrow(ranks)
  k <- ncol(ranks)
  if (w > 1 - 1e-12) return(c(NA_real_, NA_real_))
  ci <- partial_eta_ci((n - 1) * w / (1 - w), k - 1, (n - 1) * (k - 1))
  if (anyNA(ci)) ci <- c(0, w)
  away <- ranks - (k + 1) / 2
  own <- rowSums(away^2)
  left <- sum(own) - own
  if (any(left < 1e-9)) return(ci)
  sums <- colSums(away)
  without <- rowSums((rep(sums, each = n) - away)^2) / (n - 1) / left
  other <- share_ci(w, (n - 1) / n * sum((without - mean(without))^2), qt(ENDS[[2L]], n - 1))
  c(min(ci[[1L]], other[[1L]]), max(ci[[2L]], other[[2L]]))
}

# Cramer's V, from the noncentral chi-square distribution. No interval instead of [0, 0], as above.
cramer_v_ci <- function(chi2, df, most) {
  bound <- function(prob) {
    if (pchisq(chi2, df) <= prob) return(0)
    tryCatch(
      suppressWarnings(uniroot(function(l) pchisq(chi2, df, l) - prob, c(0, 10 + 4 * chi2), extendInt = "downX", tol = 1e-9)$root),
      error = function(e) NA_real_
    )
  }
  if (pchisq(chi2, df) <= ENDS[[1L]]) return(c(NA_real_, NA_real_))
  ends <- pmin(1, sqrt(c(bound(ENDS[[2L]]), bound(ENDS[[1L]])) / most))
  c(ends[[1L]], max(ends[[2L]], sqrt(chi2 / most)))
}

put_effect <- function(row, value, ci) put("effect_size", row, value = value, ci_low = ci[[1L]], ci_high = ci[[2L]])

compare_ranks <- function(data) {
  yv <- opts$outcome
  gv <- opts$group
  data <- complete_rows(data[c(yv, gv)])
  levels <- sort(unique(data[[gv]]))
  k <- length(levels)
  if (k < 2L) fail("need_two_groups", gv)
  if (k > 20L) fail("too_many_groups", gv)
  if (SIDES == 1L && k > 2L) fail("one_side_needs_two", gv)
  y <- on_paper(data[[yv]])
  if (is_constant(y)) fail("constant_column", yv)
  g <- factor(data[[gv]], levels = levels)
  refs <- vapply(levels, function(l) level_ref(gv, l), "")
  n <- as.numeric(table(g))
  if (any(n < 2)) fail("group_too_small", refs[[which(n < 2)[[1L]]]])
  if (any(n < 5)) note("tiny_groups")
  if (isTRUE(attempt(uneven_by_group(y, as.integer(g))))) note("uneven_by_group", yv)
  ranks <- rank(y)
  sums <- as.numeric(tapply(ranks, g, sum))
  means <- sums / n
  for (i in seq_len(k)) {
    put("group_ranks", refs[[i]], n = n[[i]], median = median(y[g == levels[[i]]]), mean_rank = means[[i]], sum_ranks = sums[[i]])
  }
  total <- sum(n)
  # The variance of one rank, less what ties take away.
  spread <- total * (total + 1) / 12 - tie_sum(ranks) / (12 * (total - 1))
  if (k == 2L) {
    u <- sums[[1L]] - n[[1L]] * (n[[1L]] + 1) / 2
    pairs <- n[[1L]] * n[[2L]]
    smaller <- min(u, pairs - u)
    z <- (smaller - pairs / 2) / sqrt(spread * pairs / total)
    put("mann_whitney", "mann_whitney", u = smaller, z = z, p = chance_of(z),
      p_exact = if (total <= EXACT_LIMIT) exact_rank_sum(ranks, n[[1L]], sums[[1L]]) else NA_real_)
    put_effect("rank_biserial", 2 * u / pairs - 1, rank_biserial_ci(y[g == levels[[1L]]], y[g == levels[[2L]]]))
    return(invisible())
  }
  h <- sum(n * (means - (total + 1) / 2)^2) / spread
  put("kruskal", "kruskal", h = h, df = k - 1, p = pchisq(h, k - 1, lower.tail = FALSE))
  share <- h / (total - 1)
  # It is eta squared of the ranks.
  put_effect("epsilon_squared", share, partial_eta_ci(share / (k - 1) / ((1 - share) / (total - k)), k - 1, total - k))
  # Dunn's comparisons use the ranks of the main test, so they answer the same question as it does.
  pairs <- utils::combn(k, 2L)
  gap <- means[pairs[1L, ]] - means[pairs[2L, ]]
  z <- gap / sqrt(spread * (1 / n[pairs[1L, ]] + 1 / n[pairs[2L, ]]))
  put_dunn("dunn", apply(pairs, 2L, function(i) paste(refs[i], collapse = "|")), gap, z)
}

put_dunn <- function(table_id, rows, gap, z) {
  p <- chance_of(z)
  holm <- p.adjust(p, "holm")
  for (i in seq_along(z)) {
    put(table_id, rows[[i]], rank_diff = gap[[i]], z = z[[i]], p = p[[i]], p_holm = holm[[i]], p_bonferroni = bonferroni(p)[[i]])
  }
}

# Scheffe's comparisons, shown when asked for. They are the most cautious of the usual ones.
scheffe <- function(refs, n, m, mse, df) {
  k <- length(m)
  for (i in seq_len(k - 1L)) {
    for (j in seq(i + 1L, k)) {
      d <- m[[i]] - m[[j]]
      se <- sqrt(mse * (1 / n[[i]] + 1 / n[[j]]))
      half <- sqrt((k - 1) * qf(LEVEL, k - 1, df)) * se
      put("scheffe", paste(refs[[i]], refs[[j]], sep = "|"),
        diff = d, p = pf(d^2 / se^2 / (k - 1), k - 1, df, lower.tail = FALSE), ci_low = d - half, ci_high = d + half)
    }
  }
}

# The chosen columns of the people who have all of them.
repeated_columns <- function(data) {
  data <- complete_rows(data[opts$variables])
  n <- nrow(data)
  if (n < 2L) fail("too_few_rows")
  if (n < 5L) note("tiny_sample")
  data
}

# Huynh and Feldt's epsilon stands between Greenhouse and Geisser's and 1. At the lowest value there is the
# two are equal on paper, and rounding may leave this one a hair below; anything else outside becomes 1.
upper_epsilon <- function(hf, gg) {
  if (is.finite(hf) && abs(hf - gg) < 1e-9) gg else if (!is.finite(hf) || hf > 1 || hf < gg) 1 else hf
}

repeated <- function(data) {
  vars <- opts$variables
  data <- repeated_columns(data)
  n <- nrow(data)
  k <- length(vars)
  if (SIDES == 1L && k > 2L) fail("one_side_needs_two")
  if (n >= 5L && n < 10L) note("small_sample")
  for (v in vars) put("repeated_stats", v, mean = mean(data[[v]]), n = n, sd = sd(data[[v]]), se = sd(data[[v]]) / sqrt(n))
  if (k == 2L) {
    a <- data[[1L]]
    b <- data[[2L]]
    d <- a - b
    if (all(differences(a, b) == 0)) fail("no_differences")
    if (no_spread(d, a)) fail("constant_difference")
    ref <- paste(vars, collapse = "|")
    if (n > 2L && !is_constant(a) && !is_constant(b)) {
      ct <- suppressWarnings(cor.test(a, b))
      put("paired_correlation", ref, n = n, r = ct$estimate[[1L]], p = ct$p.value)
    }
    tt <- t.test(d, conf.level = LEVEL)
    put("paired_test", ref, diff = mean(d), sd = sd(d), se = sd(d) / sqrt(n), ci_low = tt$conf.int[[1L]], ci_high = tt$conf.int[[2L]],
      t = tt$statistic[[1L]], df = n - 1, p = tt$p.value * SIDES / 2)
    ci <- t_noncentrality_ci(tt$statistic[[1L]], n - 1) / sqrt(n)
    put("effect_size", "cohen_dz", value = mean(d) / sd(d), ci_low = ci[[1L]], ci_high = ci[[2L]])
    return(invisible())
  }

  x <- as.matrix(data)
  grand <- mean(x)
  ss_effect <- n * sum((colMeans(x) - grand)^2)
  rest <- x - outer(rowMeans(x), colMeans(x), "+") + grand
  ss_error <- sum(rest^2)
  if (ss_error <= 1e-20 * max(1, sum(x^2))) fail(if (ss_effect <= 1e-20 * max(1, sum(x^2))) "no_differences" else "constant_difference")
  df1 <- k - 1
  df2 <- (n - 1) * (k - 1)
  f <- (ss_effect / df1) / (ss_error / df2)
  # How far the spreads of the differences are from equal: 1 is equal, 1 / (k - 1) the farthest.
  centre <- diag(k) - 1 / k
  s <- centre %*% cov(x) %*% centre
  gg <- sum(diag(s))^2 / (df1 * sum(s^2))
  hf <- (n * df1 * gg - 2) / (df1 * (n - 1 - df1 * gg))
  hf <- upper_epsilon(hf, gg)
  epsilon <- c(greenhouse_geisser = gg, huynh_feldt = hf, sphericity = 1)
  for (row in names(epsilon)) {
    e <- epsilon[[row]]
    put("repeated_anova", row, f = f, df1 = e * df1, df2 = e * df2, epsilon = e, p = pf(f, e * df1, e * df2, lower.tail = FALSE))
  }
  # Differences between the times that stand apart from each other, whatever pairs are taken.
  apart <- contr.helmert(k)
  apart <- sweep(apart, 2L, sqrt(colSums(apart^2)), "/")
  put_mauchly(crossprod(apart, cov(x) %*% apart), n - 1, k - 1, "repeated_mauchly")
  # With uneven spreads the uncorrected interval is too narrow, so this one has Greenhouse and Geisser's correction.
  put_effect("partial_eta_squared", ss_effect / (ss_effect + ss_error), partial_eta_ci(f, gg * df1, gg * df2))
  pairs <- utils::combn(k, 2L)
  tests <- lapply(seq_len(ncol(pairs)), function(i) {
    a <- x[, pairs[1L, i]]
    b <- x[, pairs[2L, i]]
    d <- a - b
    se <- sd(d) / sqrt(n)
    if (no_spread(d, a)) return(c(mean(d), 0, NA, if (all(differences(a, b) == 0)) 1 else NA))
    c(mean(d), se, mean(d) / se, 2 * pt(-abs(mean(d) / se), n - 1))
  })
  p <- vapply(tests, function(t) t[[4L]], 0)
  holm <- p.adjust(p, "holm", n = length(p))
  for (i in seq_along(tests)) {
    t <- tests[[i]]
    half <- qt(ENDS[[2L]], n - 1) * t[[2L]]
    put("repeated_pairs", paste(vars[pairs[, i]], collapse = "|"), diff = t[[1L]], se = t[[2L]],
      ci_low = t[[1L]] - half, ci_high = t[[1L]] + half, t = t[[3L]], p = p[[i]], p_holm = holm[[i]], p_bonferroni = bonferroni(p)[[i]])
  }
}

# Wilcoxon's signed ranks. People with no difference are left out, as in SPSS.
signed_ranks <- function(a, b) {
  d <- differences(a, b)
  moved <- d[d != 0]
  n <- length(moved)
  if (n == 0L) return(list(n = 0L, first = numeric(), second = numeric(), z = NA_real_, p = 1, p_exact = NA_real_, effect = 0, ci = c(NA_real_, NA_real_)))
  ranks <- rank(on_paper(abs(moved)))
  first <- ranks[moved > 0]
  second <- ranks[moved < 0]
  z <- (min(sum(first), sum(second)) - n * (n + 1) / 4) / sqrt(n * (n + 1) * (2 * n + 1) / 24 - tie_sum(ranks) / 48)
  list(n = n, first = first, second = second, z = z, p = chance_of(z),
    p_exact = if (n <= EXACT_LIMIT) exact_signed_rank(ranks, sum(first)) else NA_real_,
    effect = (sum(first) - sum(second)) / sum(ranks), ci = matched_ranks_ci(moved))
}

repeated_ranks <- function(data) {
  vars <- opts$variables
  data <- repeated_columns(data)
  n <- nrow(data)
  k <- length(vars)
  if (SIDES == 1L && k > 2L) fail("one_side_needs_two")
  ranks <- t(apply(on_paper(as.matrix(data)), 1L, rank))
  for (i in seq_len(k)) {
    x <- data[[i]]
    cells <- list("repeated_medians", vars[[i]], n = n, median = median(x), q1 = quartile(x, 0.25), q3 = quartile(x, 0.75))
    if (k > 2L) cells$mean_rank <- mean(ranks[, i])
    do.call(put, cells)
  }
  if (k == 2L) {
    w <- signed_ranks(data[[1L]], data[[2L]])
    if (w$n == 0L) fail("no_differences")
    table_id <- paste0("signed_ranks:", paste(vars, collapse = "|"))
    average <- function(x) if (length(x)) mean(x) else NA_real_
    put(table_id, "first_higher", n = length(w$first), mean_rank = average(w$first), sum_ranks = sum(w$first))
    put(table_id, "second_higher", n = length(w$second), mean_rank = average(w$second), sum_ranks = sum(w$second))
    put(table_id, "same_value", n = n - w$n)
    put(table_id, "total", n = n)
    put("wilcoxon", "wilcoxon", z = w$z, p = w$p, p_exact = w$p_exact)
    changed <- c(length(w$first), length(w$second))
    put("sign_test", "sign_test", n = sum(changed), p = min(1, SIDES * pbinom(min(changed), sum(changed), 0.5)))
    if (sum(changed) > 25L) {
      # SPSS prints this approximation instead of the exact p-value when more than 25 people changed.
      z <- min(0, (min(changed) + 0.5 - sum(changed) / 2) / sqrt(sum(changed) / 4))
      put("sign_test", "sign_test", z = z, p_approx = chance_of(z))
    }
    put_effect("matched_rank_biserial", w$effect, w$ci)
    return(invisible())
  }
  ties <- sum(apply(ranks, 1L, tie_sum))
  if (ties == n * (k^3 - k)) fail("no_differences")
  chi2 <- 12 * n * sum((colMeans(ranks) - (k + 1) / 2)^2) / (k * (k + 1) - ties / (n * (k - 1)))
  put("friedman", "friedman", chi2 = chi2, df = k - 1, p = pchisq(chi2, k - 1, lower.tail = FALSE))
  w <- chi2 / (n * (k - 1))
  put_effect("kendall_w", w, kendall_w_ci(ranks, w))
  pairs <- utils::combn(k, 2L)
  tests <- lapply(seq_len(ncol(pairs)), function(i) signed_ranks(data[[pairs[1L, i]]], data[[pairs[2L, i]]]))
  # One kind of p-value for the whole table, by the number of people.
  p <- vapply(tests, function(w) if (n <= EXACT_LIMIT && w$n > 0L) w$p_exact else w$p, 0)
  holm <- p.adjust(p, "holm")
  for (i in seq_along(tests)) {
    put("signed_rank_pairs", paste(vars[pairs[, i]], collapse = "|"), z = tests[[i]]$z, p = p[[i]], p_holm = holm[[i]], rank_r = tests[[i]]$effect,
      effect_low = tests[[i]]$ci[[1L]], effect_high = tests[[i]]$ci[[2L]])
  }
  note("pair_method", if (n <= EXACT_LIMIT) "exact" else "approximate")
  # The comparisons that SPSS prints after Friedman's test: Dunn's, on the ranks of all the measurements.
  gap <- colMeans(ranks)[pairs[1L, ]] - colMeans(ranks)[pairs[2L, ]]
  put_dunn("friedman_dunn", apply(pairs, 2L, function(i) paste(vars[i], collapse = "|")), gap, gap / sqrt(k * (k + 1) / (6 * n)))
}

# Counts with the share of each row.
put_counts <- function(counts, rows, cols) {
  line <- function(row, x) {
    cells <- list("crosstab", row)
    for (j in seq_along(cols)) {
      cells[[paste0("count|", cols[[j]])]] <- x[[j]]
      cells[[paste0("percent|", cols[[j]])]] <- 100 * x[[j]] / sum(x)
    }
    do.call(put, c(cells, n = sum(x)))
  }
  for (i in seq_along(rows)) line(rows[[i]], counts[i, ])
  line("total", colSums(counts))
}

put_matrix <- function(table_id, values, rows, cols) {
  for (i in seq_along(rows)) do.call(put, c(list(table_id, rows[[i]]), stats::setNames(as.list(values[i, ]), cols)))
}

wilson <- function(x, n) {
  z <- qnorm(ENDS[[2L]])
  middle <- (x + z^2 / 2) / (n + z^2)
  half <- z / (n + z^2) * sqrt(x * (n - x) / n + z^2 / 4)
  c(middle - half, middle + half)
}

# The same rule wherever two columns of categories are compared. In a table of two by two, chi-square with
# N - 1 holds its 5% down to expected counts of 1 (Campbell, 2007). In a larger one Fisher's test leads when
# an expected count is below 1 or more than a fifth of them are below 5 (Cochran).
table_test <- function(counts) {
  n <- sum(counts)
  expected <- outer(rowSums(counts), colSums(counts)) / n
  square <- length(counts) == 4L
  low <- 100 * sum(expected < 5) / length(expected)
  list(
    n = n, expected = expected, square = square, low = low,
    df = (nrow(counts) - 1) * (ncol(counts) - 1),
    chi2 = sum((counts - expected)^2 / expected),
    exact_leads = any(expected < 1) || (!square && low > 20)
  )
}

simulated_fisher <- function(counts) {
  set.seed(SIMULATION_SEED)
  fisher.test(counts, simulate.p.value = TRUE, B = SIMULATIONS)$p.value
}

association <- function(data) {
  rv <- opts$outcome
  cv <- opts$group
  data <- complete_rows(data[c(rv, cv)])
  levels <- lapply(c(rv, cv), function(v) {
    l <- sort(unique(data[[v]]))
    if (length(l) < 2L) fail("need_two_groups", v)
    if (length(l) > 20L) fail("too_many_groups", v)
    l
  })
  counts <- unclass(table(factor(data[[rv]], levels[[1L]]), factor(data[[cv]], levels[[2L]])))
  rows <- vapply(levels[[1L]], function(l) level_ref(rv, l), "")
  cols <- vapply(levels[[2L]], function(l) level_ref(cv, l), "")
  found <- table_test(counts)
  n <- found$n
  expected <- found$expected
  put_counts(counts, rows, cols)
  put_matrix("expected_counts", expected, rows, cols)

  square <- found$square
  df <- found$df
  chi2 <- found$chi2
  test <- function(row, x) put("chi_square", row, chi2 = x, df = df, p = pchisq(x, df, lower.tail = FALSE))
  if (square) {
    test("n_minus_1", chi2 * (n - 1) / n)
    test("pearson_chi2", chi2)
    gap <- abs(counts - expected)
    test("continuity", sum((gap - min(0.5, gap))^2 / expected))
    put("chi_square", "fisher", chi2 = NA_real_, df = NA_real_, p = fisher.test(counts, conf.int = FALSE)$p.value)
  } else {
    test("pearson_chi2", chi2)
    if (found$exact_leads) {
      put("chi_square", "fisher_simulated", chi2 = NA_real_, df = NA_real_, p = simulated_fisher(counts))
      note("simulation_seed", SIMULATION_SEED)
    }
    # Which cells stand out: far from 0 means more or fewer people than expected.
    put_matrix("residuals", (counts - expected) / sqrt(expected * outer(1 - rowSums(counts) / n, 1 - colSums(counts) / n)), rows, cols)
  }
  if (found$exact_leads) note("fisher_leads", sprintf("%.1f", found$low))
  most <- n * (min(dim(counts)) - 1)
  put_effect("cramer_v", sqrt(chi2 / most), cramer_v_ci(chi2, df, most))
  if (square) {
    each <- rowSums(counts)
    share <- counts[, 2L] / each
    a <- wilson(counts[1L, 2L], each[[1L]])
    b <- wilson(counts[2L, 2L], each[[2L]])
    d <- share[[1L]] - share[[2L]]
    # Newcombe's interval, which stays sensible when a share is near 0 or 100%.
    put(paste0("share_difference:", cols[[2L]]), paste(rows, collapse = "|"),
      first_percent = 100 * share[[1L]], second_percent = 100 * share[[2L]], diff_percent = 100 * d,
      ci_low_percent = 100 * (d - sqrt((share[[1L]] - a[[1L]])^2 + (b[[2L]] - share[[2L]])^2)),
      ci_high_percent = 100 * (d + sqrt((a[[2L]] - share[[1L]])^2 + (share[[2L]] - b[[1L]])^2)))
  }
}

# The same two answers given twice by the same people. The app pairs the codes of the two columns,
# because a word can have a different number in each.
mcnemar <- function(data) {
  first <- opts$outcome
  second <- opts$group
  data <- complete_rows(data[c(first, second)])
  if (nrow(data) < 2L) fail("too_few_rows")
  codes <- list(as.numeric(opts$first_codes), as.numeric(opts$second_codes))
  counts <- unclass(table(factor(data[[first]], codes[[1L]]), factor(data[[second]], codes[[2L]])))
  rows <- vapply(codes[[1L]], function(l) level_ref(first, l), "")
  cols <- vapply(codes[[2L]], function(l) level_ref(second, l), "")
  rows_seen <- rowSums(counts) > 0
  if (sum(counts[1L, 2L], counts[2L, 1L]) == 0) fail("no_differences")
  put_counts(counts[rows_seen, , drop = FALSE], rows[rows_seen], cols)
  dropped <- counts[2L, 1L]
  gained <- counts[1L, 2L]
  n <- sum(counts)
  chi2 <- (dropped - gained)^2 / (dropped + gained)
  put("mcnemar", "mcnemar", chi2 = chi2, df = 1, p = pchisq(chi2, 1, lower.tail = FALSE))
  put("mcnemar", "mcnemar_exact", chi2 = NA_real_, df = NA_real_, p = min(1, 2 * pbinom(min(dropped, gained), dropped + gained, 0.5)))
  if (dropped + gained > 25) {
    # SPSS's NPAR TESTS prints this one when more than 25 people changed.
    corrected <- max(0, abs(dropped - gained) - 1)^2 / (dropped + gained)
    put("mcnemar", "mcnemar_corrected", chi2 = corrected, df = 1, p = pchisq(corrected, 1, lower.tail = FALSE))
  }
  if (dropped + gained < 25) note("exact_leads", dropped + gained)
  # Bonett and Price's interval: one imaginary person in each changing cell.
  hi <- (dropped + 1) / (n + 2)
  lo <- (gained + 1) / (n + 2)
  half <- qnorm(ENDS[[2L]]) * sqrt((hi + lo - (hi - lo)^2) / (n + 2))
  put(paste0("share_change:", rows[[2L]]), paste(first, second, sep = "|"),
    first_percent = 100 * sum(counts[2L, ]) / n, second_percent = 100 * sum(counts[, 2L]) / n, diff_percent = 100 * (dropped - gained) / n,
    ci_low_percent = 100 * (hi - lo - half), ci_high_percent = 100 * (hi - lo + half))
}

# Are several estimates all zero, when their spread `V` was found from the differences between people? This is
# Hotelling's test, which allows for a spread that comes from few people. Without a number when there are too few of
# them, or when so many people agree that some spread is zero.
people_test <- function(b, V, people) {
  df <- length(b)
  size <- if (people > df + 1L) tryCatch(sum(b * solve(V, b)), error = function(e) NA_real_) else NA_real_
  f <- if (is.na(size) || size < 0) NA_real_ else size * (people - df) / (df * (people - 1))
  list(f = f, df1 = df, df2 = people - df, p = if (is.na(f)) NA_real_ else pf(f, df, people - df, lower.tail = FALSE))
}
