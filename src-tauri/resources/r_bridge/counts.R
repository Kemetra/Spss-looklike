# Thesis Studio: a result that counts something, such as days absent. Read by analyze_data.R after
# estimates.R.
#
# The negative binomial model (NB2) with its spread estimated together with the coefficients, by
# maximum likelihood. It contains the Poisson model, where the spread equals the average. When the
# best spread is that of Poisson, or below it, Poisson is what remains, so no test picks the model.

SPREAD_LIMIT <- 1e-7

count_likelihood <- function(y, mu, alpha) {
  if (alpha == 0) return(sum(dpois(y, mu, log = TRUE)))
  sum(dnbinom(y, size = 1 / alpha, mu = mu, log = TRUE))
}

# With a given spread. `offset` is the logarithm of the time or size in which things were counted.
fit_given_spread <- function(y, f, offset, alpha, start) {
  D <- if (is.null(f)) matrix(1, length(y), 1L) else cbind(1, f$Z)
  climb(start, function(b) {
    eta <- drop(D %*% b) + offset
    if (max(eta) > 500) return(list(value = -Inf))
    mu <- exp(eta)
    # With a given spread this curve is never negative, and one extreme count does not slow it down.
    list(value = count_likelihood(y, mu, alpha), slope = drop(crossprod(D, (y - mu) / (1 + alpha * mu))),
      information = crossprod(D * sqrt(mu * (1 + alpha * y)) / (1 + alpha * mu)))
  })
}

# The best spread for given averages: where the slope of the likelihood is zero.
best_spread <- function(y, mu) {
  if (sum((y - mu)^2 - y) <= 0) return(0)
  slope <- function(log_alpha) {
    theta <- exp(-log_alpha)
    sum(digamma(y + theta) - digamma(theta) + log(theta) + 1 - log(theta + mu) - (y + theta) / (mu + theta))
  }
  ends <- log(c(SPREAD_LIMIT, 1e4))
  values <- c(slope(ends[[1L]]), slope(ends[[2L]]))
  # Above a spread this small nothing can be told from Poisson.
  if (!all(is.finite(values)) || values[[1L]] * values[[2L]] >= 0) return(if (isTRUE(values[[2L]] < 0)) 1e4 else 0)
  exp(uniroot(slope, ends, tol = 1e-12)$root)
}

# What the errors come from: the curve of the likelihood at its top, as SPSS and Stata take it, with the
# doubt about the spread counted in. The expected curve gives other errors, those of R's glm.nb.
# For Poisson the two are the same.
curve_at_top <- function(D, y, mu, alpha) {
  curve <- crossprod(D * sqrt(mu * (1 + alpha * y)) / (1 + alpha * mu))
  if (alpha == 0) return(curve)
  theta <- 1 / alpha
  own <- -sum(trigamma(y + theta) - trigamma(theta) + alpha - 2 / (mu + theta) + (y + theta) / (mu + theta)^2)
  joined <- -drop(crossprod(D, (y - mu) * mu / (mu + theta)^2))
  # So close to Poisson that its own curve is lost in rounding: then there is nothing to count in.
  if (is.finite(own) && own > 0) curve - tcrossprod(joined) / own else curve
}

fit_counts <- function(y, f, offset, spread = TRUE) {
  q <- if (is.null(f)) 1L else ncol(f$Z) + 1L
  fit <- fit_given_spread(y, f, offset, 0, c(log(sum(y) / sum(exp(offset))), numeric(q - 1L)))
  if (is.null(fit)) return(NULL)
  D <- if (is.null(f)) matrix(1, length(y), 1L) else cbind(1, f$Z)
  average <- function(b) exp(drop(D %*% b) + offset)
  alpha <- 0
  if (spread) for (i in seq_len(500L)) {
    new <- best_spread(y, average(fit$b))
    done <- abs(new - alpha) <= 1e-10 * max(new, 1e-3)
    alpha <- new
    if (alpha == 0) break
    fit <- fit_given_spread(y, f, offset, alpha, fit$b)
    if (is.null(fit)) return(NULL)
    if (done) break
  }
  out <- list(mu = average(fit$b), alpha = alpha, value = fit$value)
  if (is.null(f)) return(out)
  A <- diag(c(1, 1 / f$size))
  A[1L, -1L] <- -f$middle / f$size
  names <- c("constant", colnames(f$X))
  root <- tryCatch(chol(curve_at_top(D, y, out$mu, alpha)), error = function(e) NULL)
  if (is.null(root)) return(NULL)
  V <- A %*% chol2inv(root) %*% t(A)
  dimnames(V) <- list(names, names)
  c(out, list(b = setNames(drop(A %*% fit$b), names), V = V))
}

counts <- function(data) {
  yv <- opts$outcome
  xs <- opts$predictors
  ev <- opts$exposure
  data <- complete_rows(data[c(yv, xs, ev)])
  if (nrow(data) < 3L) fail("too_few_rows")
  y <- data[[yv]]
  if (any(y < 0) || any(abs(y - round(y)) > 1e-9)) fail("not_counts", yv)
  y <- round(y)
  if (is_constant(y)) fail("constant_column", yv)
  offset <- numeric(length(y))
  if (!is.null(ev)) {
    if (any(data[[ev]] <= 0)) fail("exposure_not_positive", ev)
    offset <- log(data[[ev]])
  }
  f <- read_factors(data, xs)
  n <- length(y)
  k <- ncol(f$X)
  poisson <- fit_counts(y, f, offset, spread = FALSE)
  if (is.null(poisson)) name_of_separation(f, function(g) fit_counts(y, g, offset, spread = FALSE))
  best <- fit_counts(y, f, offset)
  if (is.null(best)) name_of_separation(f, function(g) fit_counts(y, g, offset))
  wide <- best$alpha > 0
  note(if (wide) "leads_negative_binomial" else "leads_poisson")

  zero_chance <- function(fit) if (fit$alpha == 0) exp(-fit$mu) else dnbinom(0, size = 1 / fit$alpha, mu = fit$mu)
  put("count_result", yv, n = n, mean = mean(y), variance = var(y), highest_count = max(y), zeros = sum(y == 0), zeros_percent = 100 * mean(y == 0))
  null <- fit_counts(y, NULL, offset, spread = wide)
  chi2 <- max(0, 2 * (best$value - null$value))
  put("count_model", "model", chi2 = chi2, df = k, p = pchisq(chi2, k, lower.tail = FALSE))
  fits <- if (wide) list(negative_binomial = best, poisson = poisson) else list(poisson = poisson)
  for (name in names(fits)) {
    m <- fits[[name]]
    size <- k + 1L + (name == "negative_binomial")
    put("count_fit", name, minus2ll = -2 * m$value, aic = -2 * m$value + 2 * size, bic = -2 * m$value + log(n) * size,
      pearson_df = sum((y - m$mu)^2 / (m$mu * (1 + m$alpha * m$mu))) / (n - size), alpha = m$alpha, expected_zeros_percent = 100 * mean(zero_chance(m)))
  }
  if (wide) {
    # The spread cannot be below that of Poisson, so half of the chi-square distribution counts.
    more <- max(0, 2 * (best$value - poisson$value))
    put("count_spread", "spread", chi2 = more, df = 1, p = pchisq(more, 1, lower.tail = FALSE) / 2)
  }
  ratio <- c("rate_ratio", "ratio_low", "ratio_high")
  put_estimates("count_coefficients", f, best$b, best$V, ratio)
  if (wide) put_estimates("poisson_coefficients", f, poisson$b, poisson$V, ratio)

  # The average count if everyone had this value and kept the rest, and their own exposure.
  for (s in scenes(data, f)) {
    D <- cbind(1, imagine(f$X, s))
    mu <- exp(drop(D %*% best$b) + offset)
    slope <- drop(crossprod(D, mu)) / sum(mu)
    half <- qnorm(ENDS[[2L]]) * sqrt(sum(slope * drop(best$V %*% slope)))
    put("count_scenes", s$row, at_value = s$at, count = mean(mu), count_low = mean(mu) * exp(-half), count_high = mean(mu) * exp(half))
  }

  chance <- zero_chance(best)
  if (sum(y == 0) - sum(chance) > 2 * sqrt(sum(chance * (1 - chance)))) note("many_zeros")
  if (n < 10 * k) note("few_people", 10 * k)
  warn_about_overlap(f$X)

  # How the slope of the likelihood at the top divides over the people, and with it what one of them moves.
  D <- cbind(1, f$X)
  weight <- 1 / (1 + best$alpha * best$mu)
  leverage <- best$mu * weight * rowSums((D %*% best$V) * D)
  person <- function() check_people(f, best, D %*% best$V * ((y - best$mu) * weight / pmax(1 - leverage, 1e-8)), function(g, rows) fit_counts(y[rows], g, offset[rows]), function(m, i) {
    mu <- exp(sum(D[i, ] * m$b) + offset[[i]])
    below <- function(q) if (m$alpha == 0) ppois(q, mu) else pnbinom(q, size = 1 / m$alpha, mu = mu)
    2 * min(below(y[[i]]), 1 - below(y[[i]] - 1))
  })
  looked_at(person = person(), bends = warn_about_curves(f$X, function(X, rows) fit_counts(y[rows], in_one(X), offset[rows])$value))
}
