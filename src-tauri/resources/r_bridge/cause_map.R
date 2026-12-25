# Thesis Studio: the cause map. Read by analyze_data.R after models.R, whose fit_ols(), estimate(),
# code_focal() and other helpers it uses.
#
# The person draws what affects what. The app works out from the drawing which columns to hold
# constant (src/views/causeMap.ts) and sends them here as covariates. This file calculates:
#   - the relationship with and without them,
#   - how strong a cause missing from the file would have to be to change the answer, from the
#     formulas in Cinelli and Hazlett (2020), "Making Sense of Sensitivity: Extending Omitted
#     Variable Bias", Journal of the Royal Statistical Society B 82(1),
#   - whether pairs of columns that the drawing leaves unconnected are unrelated in the data.

CERTAINTY <- 0.95

# The share of what is left of both the factor and the result that a missing cause would have to
# explain. f is Cohen's partial f of the factor. With `limit` above 0, enough to make the
# relationship unclear; with 0, enough to remove it.
share_to_overturn <- function(f, limit = 0) {
  over <- f - limit
  if (over <= 0) return(0)
  # Reached by a cause that explains everything left of the result.
  if (limit > 0 && f > 1 / limit) return((f^2 - limit^2) / (1 + f^2))
  (sqrt(over^4 + 4 * over^2) - over^2) / 2
}

# What is left of the relationship if a missing cause explains these shares.
after_hidden_cause <- function(e, df, r2_factor, r2_result) {
  shift <- e$se * sqrt(df * r2_result * r2_factor / (1 - r2_factor))
  b <- sign(e$b) * (abs(e$b) - shift)
  se <- e$se * sqrt((1 - r2_result) / (1 - r2_factor) * df / (df - 1))
  half <- qt((1 + CERTAINTY) / 2, df - 1) * se
  list(b = b, ci_low = b - half, ci_high = b + half)
}

# The shares of a missing cause `times` as strong as a column that is held constant. NULL when the
# factor has less left than such a cause would explain.
shares_like <- function(times, with_factor, with_result) {
  r2_factor <- times * with_factor / (1 - with_factor)
  if (r2_factor >= 1) return(NULL)
  overlap <- times * with_factor^2 / ((1 - times * with_factor) * (1 - with_factor))
  if (times * with_factor >= 1 || overlap >= 1) return(NULL)
  r2_result <- ((sqrt(times) + sqrt(overlap)) / sqrt(1 - overlap))^2 * with_result / (1 - with_result)
  list(factor = r2_factor, result = min(r2_result, 1))
}

# How much of what the other columns leave unexplained in y the columns `added` explain.
partial_share <- function(y, others, added) {
  left <- function(X) sum(qr.resid(qr(cbind(1, X)), y)^2)
  before <- left(others)
  max(0, 1 - left(cbind(others, added)) / before)
}

hidden_causes <- function(e, df, y, X, groups) {
  clear <- e$ci_low > 0 || e$ci_high < 0
  for (key in names(groups)) {
    others <- do.call(cbind, c(list(matrix(0, length(y), 0L)), groups[names(groups) != key]))
    with_factor <- partial_share(X, others, groups[[key]])
    with_result <- partial_share(y, cbind(X, others), groups[[key]])
    if (with_factor >= 1 - 1e-8 || with_result >= 1 - 1e-8) next
    left_at <- function(times) {
      s <- shares_like(times, with_factor, with_result)
      if (is.null(s)) NULL else c(after_hidden_cause(e, df, s$factor, s$result), s)
    }
    for (times in 1:3) {
      left <- left_at(times)
      if (is.null(left)) break
      put("hidden_cause", paste0(key, "|x", times), times = times, r2_factor = 100 * left$factor, r2_result = 100 * left$result,
        b = left$b, ci_low = left$ci_low, ci_high = left$ci_high)
    }
    # The first strength at which the relationship is gone, and at which it is no longer clear.
    # A column unrelated to the factor or to the result cannot stand for a disturbing cause.
    first_time <- function(remains) {
      if (!clear || with_factor < 1e-12 || with_result < 1e-12) return(NA_real_)
      grid <- c(seq(0, 10, 0.25), seq(11, 100, 1))
      values <- vapply(grid, function(times) { left <- left_at(times); if (is.null(left)) NA_real_ else remains(left) }, 0)
      gone <- which(!is.na(values) & values <= 0)
      if (length(gone) == 0L) return(NA_real_)
      if (gone[[1L]] == 1L) return(0)
      uniroot(function(times) remains(left_at(times)), grid[gone[[1L]] - 0:1][2:1], tol = 1e-10)$root
    }
    way <- sign(e$b)
    unclear <- first_time(function(left) if (way > 0) left$ci_low else -left$ci_high)
    gone <- first_time(function(left) way * left$b)
    if (!is.na(unclear)) put("hidden_limit", key, times_unclear = unclear, times_gone = gone)
  }
}

# Are a and b related once the columns in `given` are held constant? For two quantities this is the
# partial correlation. Categories take part through all their groups (Pillai's trace).
unrelated_test <- function(data, a, b, given) {
  data <- data[stats::complete.cases(data[c(a, b, given)]), c(a, b, given), drop = FALSE]
  n <- nrow(data)
  code <- function(key) {
    x <- data[[key]]
    if (is_constant(x)) return(NULL)
    if (!key %in% opts$categorical) return(matrix((x - mean(x)) / sd(x)))
    levels <- sort(unique(x))
    vapply(levels[-1L], function(l) as.numeric(x == l), numeric(n))
  }
  if (n < 5L) return(NULL)
  sides <- lapply(c(a, b), code)
  if (any(vapply(sides, is.null, NA))) return(NULL)
  fixed <- qr(do.call(cbind, c(list(rep(1, n)), Filter(Negate(is.null), lapply(given, code)))), tol = 1e-9)
  left <- lapply(sides, function(m) {
    rest <- qr.resid(fixed, m)
    # A column that the fixed ones explain completely has nothing left to compare.
    kept <- colSums(rest^2) > 1e-10 * colSums(m^2)
    if (!all(kept)) NULL else qr(rest, tol = 1e-9)
  })
  if (any(vapply(left, is.null, NA))) return(NULL)
  p <- left[[1L]]$rank
  q <- left[[2L]]$rank
  s <- min(p, q)
  error_df <- n - fixed$rank - p - q + s
  if (error_df < 1L) return(NULL)
  shared <- crossprod(qr.Q(left[[1L]])[, seq_len(p), drop = FALSE], qr.Q(left[[2L]])[, seq_len(q), drop = FALSE])
  trace <- min(sum(shared^2), s)
  if (s - trace < 1e-12) return(NULL)
  # The sign means something only between two single columns.
  r <- sqrt(trace / s)
  if (p == 1L && q == 1L) r <- r * sign(sum(qr.resid(fixed, sides[[1L]]) * qr.resid(fixed, sides[[2L]])))
  df1 <- p * q
  df2 <- s * error_df
  list(r = r, n = n, p = pf(trace / (s - trace) * df2 / df1, df1, df2, lower.tail = FALSE))
}

map_checks <- function(data) {
  checks <- opts[grepl("^check[0-9]+$", names(opts))]
  tests <- lapply(checks, function(keys) unrelated_test(data, keys[[1L]], keys[[2L]], keys[-(1:2)]))
  done <- !vapply(tests, is.null, NA)
  if (any(!done)) note("checks_left_out", sum(!done))
  adjusted <- p.adjust(vapply(tests[done], function(t) t$p, 0), "holm")
  for (i in seq_along(adjusted)) {
    t <- tests[done][[i]]
    put("map_checks", paste(checks[done][[i]], collapse = "|"), r = t$r, n = t$n, p = t$p, p_holm = adjusted[[i]])
  }
}

cause_map <- function(all_data) {
  y <- opts$outcome
  x <- opts$focal
  data <- complete_rows(all_data[c(y, x, opts$covariates)])
  if (nrow(data) < 3L) fail("too_few_rows")
  check_quantity(data[[y]], y)
  X <- code_focal(data)
  groups <- lapply(setNames(opts$covariates, opts$covariates), function(v) code_column(data[[v]], v))
  C <- do.call(cbind, c(list(matrix(0, nrow(data), 0L)), groups))
  one <- setNames(1, colnames(X))
  if (x %in% opts$categorical) note("two_groups", colnames(X))
  binary <- two_values(X)
  size <- (if (binary) 1 else sd(X)) / sd(data[[y]])
  if (binary) note("partly_standardised", x)

  # The coefficients of the columns held constant are not shown: they are not effects of those
  # columns, although a table of them invites that reading.
  fits <- list(alone = fit_ols(data[[y]], X))
  if (ncol(C) > 0L) fits$held <- fit_ols(data[[y]], cbind(X, C))
  for (row in names(fits)) {
    e <- estimate(fits[[row]], one)
    put("map_effect", row, b = e$b, se = e$se, t = e$t, p = e$p, ci_low = e$ci_low, ci_high = e$ci_high, std_effect = e$b * size)
  }
  fit <- fits[[length(fits)]]
  if (fit$df < 2L) fail("too_few_rows")
  f <- abs(e$t) / sqrt(fit$df)
  limit <- qt((1 + CERTAINTY) / 2, fit$df - 1) / sqrt(fit$df - 1)
  put("overturn", x, partial_r2 = 100 * f^2 / (1 + f^2), to_unclear = 100 * share_to_overturn(f, limit), to_gone = 100 * share_to_overturn(f))
  hidden_causes(e, fit$df, data[[y]], X[, 1L], groups)
  map_checks(all_data)
  warn_about_overlap(fit$X)
  warn_about_sample(fit)
}
