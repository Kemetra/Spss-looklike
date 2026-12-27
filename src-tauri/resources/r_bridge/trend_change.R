# Thesis Studio: did a trend change when something new began? Read by analyze_data.R.
#
# Interrupted time series: one line before the change and one after it, with errors that remember the
# period before (AR(1)), by restricted maximum likelihood and Satterthwaite's degrees of freedom.
# opts$group is the time column, or missing when the rows are the periods in order. opts$number is the
# first period after the change, in the units of that column.

MOST_PERIODS <- 600L
FEW_PERIODS <- 8L

trend_change <- function(data) {
  yv <- opts$outcome
  tv <- opts$group
  y <- data[[yv]]
  when <- if (is.null(tv)) seq_along(y) else data[[tv]]
  ok <- !is.na(y) & !is.na(when)
  if (!all(ok)) note("excluded_rows", sum(!ok))
  put("_n", "used", value = sum(ok))
  y <- y[ok]
  when <- when[ok]
  times <- sort(unique(when))
  if (length(times) < length(when)) {
    note("averaged_periods", length(times))
    y <- as.numeric(tapply(y, factor(when, levels = times), mean))
  } else y <- y[order(when)]
  n <- length(times)
  if (n > MOST_PERIODS) fail("too_many_periods", MOST_PERIODS)
  if (n < 6L) fail("few_periods")
  place <- periods(times, tv)
  # Where the change falls among the periods; it may name one that is missing.
  first <- which(times >= as.numeric(opts$number))
  before <- if (length(first)) first[[1L]] - 1L else n
  if (before < 3L || n - before < 3L) fail("few_periods")
  if (before < FEW_PERIODS || n - before < FEW_PERIODS) note("short_side", min(before, n - before))
  if (is_constant(y)) fail("constant_column", yv)
  t <- place - place[[before + 1L]]
  after <- as.numeric(t >= 0)
  X <- cbind(level_before = 1, slope_before = t, jump = after, slope_change = after * t)
  X <- cbind(X, seasons(place))
  p <- ncol(X)
  if (n < p + 3L || qr(X)$rank < p) fail("few_periods")
  fit <- ar1_fit(y, X, place)
  if (is.null(fit)) fail("perfect_line")

  line <- function(id, row, L, ...) {
    e <- ar1_contrast(fit, L)
    half <- qt(ENDS[[2L]], e$df) * e$se
    put(id, row, ..., b = e$b, se = e$se, t = e$b / e$se, df_real = e$df, p = 2 * pt(-abs(e$b / e$se), e$df), ci_low = e$b - half, ci_high = e$b + half)
  }
  unit <- function(...) { L <- numeric(p); L[c(...)] <- 1; L }
  put("trend_model", "model", before_n = before, after_n = n - before, phi = fit$phi, see = sqrt(fit$s2))
  line("trend_coefficients", "slope_before", unit(2))
  line("trend_coefficients", "jump", unit(3))
  line("trend_coefficients", "slope_change", unit(4))
  line("trend_coefficients", "slope_after", unit(2, 4))
  # At the last period: what came, against what the first line alone leads to.
  last <- X[n, ]
  without <- last
  without[3:4] <- 0
  gap <- last - without
  line("trend_gap", "last_period", gap, with_change = sum(last * fit$b), without_change = sum(without * fit$b))
  old <- X
  old[, 3:4] <- 0
  fitted <- drop(X %*% fit$b)
  expected <- drop(old %*% fit$b)
  for (i in seq_len(n)) put("trend_points", paste0("period", i), time = times[[i]], value = y[[i]], fitted = fitted[[i]], expected = if (after[[i]] == 1) expected[[i]] else NA_real_)
}

# The place of each period, counted in steps. Gaps are allowed, uneven steps are not.
periods <- function(times, tv) {
  # Months written as 202401: December and January are one step apart.
  months <- all(times == round(times) & times >= 190001 & times <= 210012 & times %% 100 >= 1 & times %% 100 <= 12)
  if (months) {
    note("months_read")
    times <- 12 * (times %/% 100) + times %% 100
  }
  step <- min(diff(times))
  place <- (times - times[[1L]]) / step
  if (any(abs(place - round(place)) > 1e-6 * pmax(1, place))) fail("uneven_times", tv)
  place <- round(place)
  missing <- max(place) + 1 - length(place)
  if (missing > length(place)) fail("uneven_times", tv)
  if (missing > 0) note("missing_periods", missing)
  place
}

# Waves that come back every year: all three for quarters, the first two pairs for months.
seasons <- function(place) {
  wave <- function(per, f) cbind(sin(2 * pi * place / per), cos(2 * pi * place / per))[, f, drop = FALSE]
  switch(opts$task, quarters = cbind(wave(4, 1:2), wave(2, 2)), months = cbind(wave(12, 1:2), wave(6, 1:2)), NULL)
}

ar1_parts <- function(phi, y, X, place) {
  # Whitening by hand: each period minus what the one before it says. Gaps weaken the memory.
  n <- length(y)
  memory <- sign(phi)^diff(place) * abs(phi)^diff(place)
  scale <- sqrt(1 - memory^2)
  white <- function(M) rbind(M[1L, ], (M[-1L, , drop = FALSE] - memory * M[-n, , drop = FALSE]) / scale)
  Xw <- white(X)
  yw <- white(cbind(y))
  q <- qr(Xw)
  b <- qr.coef(q, yw)
  list(b = drop(b), rss = sum((yw - Xw %*% b)^2), XtX = crossprod(Xw), logdet = 2 * sum(log(scale)))
}

# Minus the restricted log-likelihood, without its constant.
ar1_cost <- function(phi, log_s2, y, X, place) {
  a <- ar1_parts(phi, y, X, place)
  df <- length(y) - ncol(X)
  0.5 * (df * log_s2 + a$rss * exp(-log_s2) + a$logdet + as.numeric(determinant(a$XtX)$modulus))
}

ar1_fit <- function(y, X, place) {
  df <- length(y) - ncol(X)
  s2_of <- function(phi) ar1_parts(phi, y, X, place)$rss / df
  if (s2_of(0) < 1e-20 * max(abs(y))^2) return(NULL)
  cost <- function(phi) ar1_cost(phi, log(s2_of(phi)), y, X, place)
  tries <- seq(-0.95, 0.95, by = 0.05)
  best <- tries[[which.min(vapply(tries, cost, 0))]]
  phi <- optimize(cost, pmin(0.99, pmax(-0.99, best + c(-0.05, 0.05))), tol = 1e-10)$minimum
  a <- ar1_parts(phi, y, X, place)
  s2 <- a$rss / df
  # How surely the two spreads are known, from the bend of the likelihood around its top.
  at <- c(phi, log(s2))
  h <- c(1e-4, 1e-3)
  f <- function(d1, d2) ar1_cost(at[[1L]] + d1 * h[[1L]], at[[2L]] + d2 * h[[2L]], y, X, place)
  H <- matrix(0, 2L, 2L)
  H[1, 1] <- (f(1, 0) - 2 * f(0, 0) + f(-1, 0)) / h[[1L]]^2
  H[2, 2] <- (f(0, 1) - 2 * f(0, 0) + f(0, -1)) / h[[2L]]^2
  H[1, 2] <- H[2, 1] <- (f(1, 1) - f(1, -1) - f(-1, 1) + f(-1, -1)) / (4 * h[[1L]] * h[[2L]])
  list(b = a$b, C = s2 * solve(a$XtX), phi = phi, s2 = s2, H = H, df = df,
    C_at = function(phi) s2 * solve(ar1_parts(phi, y, X, place)$XtX))
}

ar1_contrast <- function(fit, L) {
  v <- function(C) drop(L %*% C %*% L)
  size <- v(fit$C)
  # The variance is proportional to s2, so its slope along log(s2) is itself.
  slope <- c((v(fit$C_at(fit$phi + 1e-5)) - v(fit$C_at(fit$phi - 1e-5))) / 2e-5, size)
  df <- tryCatch(2 * size^2 / drop(slope %*% solve(fit$H, slope)), error = function(e) fit$df)
  if (!is.finite(df) || df <= 0) df <- fit$df
  list(b = sum(L * fit$b), se = sqrt(size), df = min(max(df, 1), fit$df))
}
