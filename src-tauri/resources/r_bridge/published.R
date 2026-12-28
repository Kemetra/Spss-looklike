# Thesis Studio: numbers taken from the tables of a published study. Read by analyze_data.R, whose
# helpers it uses. data.csv holds what the person typed, not the answers of people.

# One row per group: its code, mean, standard deviation and number of people. The tables are those
# of compare_groups(), so that the two read the same.
published_groups <- function(data) {
  names(data) <- c("group", "mean", "sd", "n")
  k <- nrow(data)
  refs <- vapply(data$group, function(l) level_ref("V1", l), "")
  m <- data$mean
  s <- data$sd
  n <- data$n
  put("_n", "used", value = sum(n))
  for (i in seq_len(k)) put("group_stats", refs[[i]], n = n[[i]], mean = m[[i]], sd = s[[i]], se = s[[i]] / sqrt(n[[i]]))
  if (any(n < 5)) note("tiny_groups") else if (any(n < 10)) note("small_groups")
  if (all(s == 0)) fail("no_spread")
  se2 <- s^2 / n
  grand <- sum(n * m) / sum(n)
  between <- sum(n * (m - grand)^2)
  within <- sum((n - 1) * s^2)
  df2 <- sum(n) - k
  if (k == 2L) {
    d <- m[[1L]] - m[[2L]]
    pooled <- sqrt(within / df2)
    ses <- c(welch = sqrt(sum(se2)), equal = pooled * sqrt(sum(1 / n)))
    dfs <- c(welch = sum(se2)^2 / sum(se2^2 / (n - 1)), equal = df2)
    for (kind in names(ses)) {
      half <- qt(ENDS[[2L]], dfs[[kind]]) * ses[[kind]]
      put("t_test", kind, t = d / ses[[kind]], df = dfs[[kind]], p = 2 * pt(-abs(d / ses[[kind]]), dfs[[kind]]),
        diff = d, se_diff = ses[[kind]], ci_low = d - half, ci_high = d + half)
    }
    ci <- cohen_d_ci(d / ses[["equal"]], n)
    put("effect_size", "cohen_d", value = d / pooled, ci_low = ci[[1L]], ci_high = ci[[2L]])
    return(invisible())
  }
  if (all(s > 0)) {
    w <- 1 / se2
    centre <- sum(w * m) / sum(w)
    spare <- sum((1 - w / sum(w))^2 / (n - 1)) / (k^2 - 1)
    f <- sum(w * (m - centre)^2) / (k - 1) / (1 + 2 * (k - 2) * spare)
    put("welch_anova", "welch", f = f, df1 = k - 1, df2 = 1 / (3 * spare), p = pf(f, k - 1, 1 / (3 * spare), lower.tail = FALSE))
  } else note("group_without_spread", refs[[which(s == 0)[[1L]]]])
  pairwise("games_howell", refs, m, function(i, j) {
    c(sqrt((se2[[i]] + se2[[j]]) / 2),
      (se2[[i]] + se2[[j]])^2 / (se2[[i]]^2 / (n[[i]] - 1) + se2[[j]]^2 / (n[[j]] - 1)))
  })
  ms <- within / df2
  f <- between / (k - 1) / ms
  put("anova", "between", ss = between, df = k - 1, ms = between / (k - 1), f = f, p = pf(f, k - 1, df2, lower.tail = FALSE))
  put("anova", "within", ss = within, df = df2, ms = ms, f = NA_real_, p = NA_real_)
  put("anova", "total", ss = between + within, df = sum(n) - 1, ms = NA_real_, f = NA_real_, p = NA_real_)
  pairwise("tukey", refs, m, function(i, j) c(sqrt(ms / 2 * (1 / n[[i]] + 1 / n[[j]])), df2))
  ci <- eta_squared_ci(f, k - 1, df2, sum(n))
  put("effect_size", "eta_squared", value = between / (between + within), ci_low = ci[[1L]], ci_high = ci[[2L]])
}

# A correlation table, one column per measure and the result last, then a row of standard deviations
# (or empty). Gives the regression that the study could have reported.
published_matrix <- function(data) {
  k <- ncol(data)
  keys <- names(data)
  n <- as.numeric(opts$n)
  R <- as.matrix(data[seq_len(k), ])
  sds <- as.numeric(data[k + 1L, ])
  known <- !anyNA(sds)
  put("_n", "used", value = n)
  p <- k - 1L
  df <- n - p - 1
  if (df < 1) fail("too_few_rows")
  values <- eigen(R, symmetric = TRUE, only.values = TRUE)$values
  # Two printed digits can push a nearly singular table a little below zero, so this is not proof.
  if (min(values) <= 1e-8) fail("impossible_table")
  for (i in seq_len(k - 1L)) for (j in seq(i + 1L, k)) {
    r <- R[i, j]
    t <- r * sqrt((n - 2) / (1 - r^2))
    half <- if (n > 3) qnorm(ENDS[[2L]]) / sqrt(n - 3) else NA_real_
    put("correlation_pairs", paste(keys[[i]], keys[[j]], sep = "|"), r = r, ci_low = tanh(atanh(r) - half),
      ci_high = tanh(atanh(r) + half), p = 2 * pt(-abs(t), n - 2), n = n)
  }
  xs <- seq_len(p)
  inverse <- solve(R[xs, xs, drop = FALSE])
  beta <- drop(inverse %*% R[xs, k])
  r2 <- sum(beta * R[xs, k])
  put("model", "model", r = sqrt(r2), r2 = r2, adj_r2 = 1 - (1 - r2) * (n - 1) / df,
    see = if (known) sds[[k]] * sqrt((1 - r2) * (n - 1) / df) else NA_real_, n = n)
  f <- r2 / p / ((1 - r2) / df)
  put("model_fit", keys[[k]], r2 = r2, f = f, df1 = p, df2 = df, p = pf(f, p, df, lower.tail = FALSE))
  se <- sqrt((1 - r2) / df * diag(inverse))
  for (j in xs) {
    size <- if (known) sds[[k]] / sds[[j]] else NA_real_
    half <- qt(ENDS[[2L]], df) * se[[j]]
    put("published_slopes", keys[[j]], b = beta[[j]] * size, se = se[[j]] * size, beta = beta[[j]], t = beta[[j]] / se[[j]],
      p = 2 * pt(-abs(beta[[j]] / se[[j]]), df), ci_low = (beta[[j]] - half) * size, ci_high = (beta[[j]] + half) * size,
      vif = inverse[j, j])
  }
}

# One row per printed result. `half` is half a unit of the last printed digit: every value that
# rounds to what was printed is allowed.
published_check <- function(data) {
  names(data) <- c("kind", "value", "half", "df1", "df2", "p", "p_half", "relation", "n", "items")
  put("_n", "used", value = nrow(data))
  tail_of <- function(kind, v, df1, df2) switch(kind,
    2 * pt(-abs(v), df1), pf(v, df1, df2, lower.tail = FALSE), {
      v <- min(abs(v), 1)
      2 * pt(-v * sqrt(df1 / (1 - v^2)), df1)
    }, pchisq(v, df1, lower.tail = FALSE), 2 * pnorm(-abs(v)))
  for (i in seq_len(nrow(data))) {
    d <- data[i, ]
    row <- paste0("check", i)
    if (d$kind == 6) {
      # A mean of whole-number answers is a whole number divided by the number of answers.
      answers <- d$n * d$items
      nearest <- round(d$value * answers) / answers
      put("published_means", row, reported = d$value, answers = answers, nearest = nearest,
        # With this many answers every printed mean is possible.
        verdict = if (answers * 2 * d$half >= 1) 2 else as.numeric(abs(nearest - d$value) <= d$half * (1 + 1e-9)))
      next
    }
    size <- abs(d$value)
    # A larger statistic always means a smaller p.
    low <- tail_of(d$kind, size + d$half, d$df1, d$df2)
    high <- tail_of(d$kind, max(size - d$half, 0), d$df1, d$df2)
    p <- tail_of(d$kind, size, d$df1, d$df2)
    hair <- 1e-12
    fits <- function(low, high) switch(as.character(d$relation),
      "0" = low <= d$p + d$p_half + hair && high >= d$p - d$p_half - hair,
      "-1" = low < d$p, "1" = high > d$p)
    ok <- fits(low, high)
    one_sided <- !ok && d$kind %in% c(1, 3, 5) && fits(low / 2, high / 2)
    said <- if (d$relation == -1) d$p <= 0.05 else if (d$relation == 1) if (d$p >= 0.05) FALSE else NA else d$p <= 0.05
    put("published_tests", row, reported_p = d$p, relation = d$relation, p = p, p_low = low, p_high = high,
      verdict = if (ok) 1 else if (one_sided) 3 else 0,
      changes = if (ok || one_sided || is.na(said)) 0 else as.numeric(said != (p <= 0.05)))
  }
}
