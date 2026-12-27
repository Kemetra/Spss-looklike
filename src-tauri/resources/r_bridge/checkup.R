# Thesis Studio: can a linear regression be trusted? Read by analyze_data.R after models.R, which
# defines code_column() and fit_ols().
#
# Two parts. Four checks of what the regression assumes, and what happens to every conclusion when
# one person is taken away. Nothing here changes the regression or removes anyone.

LISTED_PEOPLE <- 10L
# Shapiro and Wilk's test is defined up to this many people.
SHAPIRO_LIMIT <- 5000L

checkup <- function(data) {
  yv <- opts$outcome
  xs <- opts$predictors
  given <- data[[yv]]
  data <- complete_or_means(data[c(yv, xs)], opts$categorical)
  if (nrow(data) < 3L) fail("too_few_rows")
  y <- data[[yv]]
  check_quantity(as_answered(y, given), yv)
  X <- do.call(cbind, lapply(xs, function(v) code_column(data[[v]], v)))
  n <- length(y)
  k <- ncol(X)
  if (n < k + 5L) fail("too_few_rows")
  robust <- identical(opts$errors, "hc3")
  model <- fit_ols(y, X)
  D <- cbind(constant = 1, X)
  guess <- drop(D %*% model$b)
  e <- y - guess
  df <- model$df
  mse <- sum(e^2) / df
  q <- qr(D)
  h <- rowSums(qr.Q(q)^2)

  # The errors: are they spread evenly, straight, and shaped like a bell?
  auxiliary <- function(target, M) {
    M <- cbind(1, M)
    f <- qr(M)
    left <- sum(qr.resid(f, target)^2)
    list(r2 = 1 - left / sum((target - mean(target))^2), rank = f$rank, left = left)
  }
  u <- auxiliary(e^2, X)
  put_check <- function(row, statistic, df1, df2, p) put("assumption_checks", row, statistic = statistic, df1 = df1, df2 = df2, p = p)
  # Koenker's version, which does not need bell-shaped errors.
  put_check("even_spread", n * u$r2, u$rank - 1L, NA_real_, pchisq(n * u$r2, u$rank - 1L, lower.tail = FALSE))
  z <- (guess - mean(guess)) / sd(guess)
  bent <- auxiliary(y, cbind(X, z^2, z^3))
  extra <- bent$rank - k - 1L
  if (extra > 0L && n > bent$rank) {
    f <- (sum(e^2) - bent$left) / extra / (bent$left / (n - bent$rank))
    put_check("straight_line", f, extra, n - bent$rank, pf(f, extra, n - bent$rank, lower.tail = FALSE))
  }
  if (n <= SHAPIRO_LIMIT) {
    w <- shapiro.test(e)
    put_check("bell_shape", w$statistic[[1L]], NA_real_, NA_real_, w$p.value)
  }
  put("error_shape", "errors", skewness = skewness_of(e), kurtosis = kurtosis_of(e),
    durbin_watson = sum(diff(e)^2) / sum(e^2))
  note("people_per_factor", floor(n / k))

  # Someone who alone decides a coefficient cannot be taken away.
  can <- h < 1 - 1e-8
  if (!all(can)) note("alone_people", sum(!can))
  s2 <- ifelse(can, (sum(e^2) - e^2 / (1 - h)) / (df - 1L), NA_real_)
  outside <- ifelse(can & s2 > 0, e / sqrt(s2 * (1 - h)), NA_real_)
  cook <- ifelse(can, e^2 * h / (mse * (k + 1L) * (1 - h)^2), NA_real_)
  p_out <- pmin(1, n * 2 * pt(-abs(outside), df - 1L))
  put("people_counts", "far_from_line", n = sum(p_out < 0.05, na.rm = TRUE))
  put("people_counts", "strong_pull", n = sum(cook > 1, na.rm = TRUE))
  put("people_counts", "some_pull", n = sum(cook > 4 / n, na.rm = TRUE))

  # The coefficients without each person, one row for each: b - (X'X)^-1 x e / (1 - h).
  XX <- chol2inv(qr.R(q))
  change <- (D %*% XX) * ifelse(can, e / (1 - h), NA_real_)
  without <- sweep(-change, 2L, model$b, "+")
  colnames(without) <- colnames(D)
  if (robust) {
    # HC3 has no short formula for this, so the regression is fitted again. Only the people who can
    # matter are tried, because the others move the coefficients less.
    tried <- head(order(-ifelse(is.na(cook), -1, cook)), 200L)
    tried <- tried[can[tried]]
    P <- matrix(NA_real_, n, k)
    for (i in tried) {
      Z <- D[-i, , drop = FALSE]
      again <- qr(Z)
      if (again$rank < k + 1L) next
      left <- 1 - rowSums(qr.Q(again)^2)
      if (any(left < 1e-8)) next
      M <- backsolve(qr.R(again), t(qr.Q(again))) * rep(qr.resid(again, y[-i]) / left, each = k + 1L)
      P[i, ] <- 2 * pt(-abs(without[i, -1L]) / sqrt(rowSums(M^2))[-1L], df - 1L)
    }
    if (length(tried) < sum(can)) note("tried_people", length(tried))
  } else {
    # The diagonal of the inverse without a person grows by the square of the row of D XX.
    grown <- sweep((D %*% XX)^2 / (1 - ifelse(can, h, NA_real_)), 2L, diag(XX), "+")
    P <- 2 * pt(-abs(without / sqrt(grown * s2)), df - 1L)[, -1L, drop = FALSE]
  }
  number <- as.integer(rownames(data))
  p_now <- 2 * pt(-abs(model$b / sqrt(diag(model$V))), df)[-1L]
  for (j in seq_len(k)) {
    b <- without[, j + 1L]
    now <- p_now[[j]] < 0.05
    turned <- which((P[, j] < 0.05) != now | sign(b) != sign(model$b[[j + 1L]]) & now)
    put("without_one", colnames(X)[[j]], b = model$b[[j + 1L]], p = p_now[[j]],
      b_lowest = min(b, na.rm = TRUE), b_highest = max(b, na.rm = TRUE),
      p_lowest = min(P[, j], na.rm = TRUE), p_highest = max(P[, j], na.rm = TRUE), turning_people = length(turned))
  }
  listed <- which(cook > 4 / n | p_out < 0.05)
  listed <- head(listed[order(-cook[listed])], LISTED_PEOPLE)
  for (i in listed) {
    put("pulling_people", paste0("row", number[[i]]), actual = y[[i]], predicted = guess[[i]], studentized = outside[[i]], leverage = h[[i]], cook = cook[[i]])
  }
}
