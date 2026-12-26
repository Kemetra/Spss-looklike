# Thesis Studio: more ways to look at the reliability of a questionnaire. Read by analyze_data.R after
# raters.R, which defines judge_amounts().
#
# Halves and Guttman's lambdas are calculated from the covariances of the items, omega from a model of
# one axis (maximum likelihood), and the same questionnaire given twice from the two scores of each person.

OMEGA_SAMPLES <- 1000L

steadiness <- function(data) {
  if (identical(opts$task, "twice")) given_twice(data) else one_time(data)
}

put_half <- function(row, X, first) {
  k <- ncol(X)
  sides <- list(X[, first, drop = FALSE], X[, -first, drop = FALSE])
  a <- rowSums(sides[[1L]])
  b <- rowSums(sides[[2L]])
  if (is_constant(a) || is_constant(b)) return(invisible())
  r <- cor(a, b)
  share <- length(first) * (k - length(first)) / k^2
  # Horst's formula, for halves that differ in length. With equal halves it is Spearman and Brown's.
  unequal <- if (r <= 0 || r > 1 - 1e-12) NA_real_ else (-r^2 + sqrt(r^4 + 4 * r^2 * (1 - r^2) * share)) / (2 * (1 - r^2) * share)
  alpha <- vapply(sides, function(S) if (ncol(S) > 1L) alpha_of(S) else NA_real_, 0)
  put("halves", row, items_first = length(first), items_second = k - length(first), alpha_first = alpha[[1L]], alpha_second = alpha[[2L]],
    r = r, spearman_brown = 2 * r / (1 + r), spearman_brown_unequal = unequal, guttman = 2 * (1 - (var(a) + var(b)) / var(rowSums(X))))
}

# McDonald's omega for one axis: what the items share, out of the whole variance of their sum. NULL when
# the model cannot be fitted.
omega_of <- function(S) {
  fit <- tryCatch(suppressWarnings(stats::factanal(factors = 1L, covmat = stats::cov2cor(S), control = list(opt = list(factr = 1e3)))), error = function(e) NULL)
  if (is.null(fit) || !isTRUE(fit$converged)) return(NULL)
  size <- sqrt(diag(S))
  common <- sum(fit$loadings[, 1L] * size)^2
  list(omega = common / (common + sum(fit$uniquenesses * size^2)), loadings = fit$loadings[, 1L] * sign(sum(fit$loadings[, 1L])), stuck = fit$uniquenesses < 0.006)
}

one_time <- function(data) {
  items <- opts$variables
  data <- complete_rows(data[items])
  n <- nrow(data)
  k <- length(items)
  if (n < 3L) fail("too_few_rows")
  for (v in items) if (is_constant(data[[v]])) fail("constant_column", v)
  X <- as.matrix(data)
  if (var(rowSums(X)) == 0) fail("constant_total")
  put_half("first_second", X, seq_len(ceiling(k / 2)))
  put_half("odd_even", X, seq(1L, k, 2L))

  S <- cov(X)
  whole <- sum(S)
  apart <- S - diag(diag(S))
  squares <- colSums(apart^2)
  lambda1 <- 1 - sum(diag(S)) / whole
  put("lambdas", "lambda1", value = lambda1)
  put("lambdas", "lambda2", value = lambda1 + sqrt(k / (k - 1) * sum(squares)) / whole)
  put("lambdas", "lambda3", value = k / (k - 1) * lambda1)
  half <- seq_len(ceiling(k / 2))
  put("lambdas", "lambda4", value = 2 * (1 - (sum(S[half, half]) + sum(S[-half, -half])) / whole))
  put("lambdas", "lambda5", value = lambda1 + 2 * sqrt(max(squares)) / whole)
  inverse <- tryCatch(solve(S, tol = 1e-12), error = function(e) NULL)
  put("lambdas", "lambda6", value = if (is.null(inverse)) NA_real_ else 1 - sum(1 / diag(inverse)) / whole)

  put_model <- function(o, ci) put("omega", "scale", omega = o$omega, ci_low = ci[[1L]], ci_high = ci[[2L]], alpha = alpha_of(X), items = k, n = n)
  o <- if (k > 2L) omega_of(S)
  if (is.null(o)) {
    note(if (k > 2L) "omega_unavailable" else "omega_three_items")
  } else {
    set.seed(20251225L, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
    again <- unlist(lapply(seq_len(OMEGA_SAMPLES), function(i) {
      Y <- X[sample.int(n, replace = TRUE), , drop = FALSE]
      if (any(apply(Y, 2L, is_constant))) NULL else omega_of(cov(Y))$omega
    }))
    put_model(o, if (length(again) >= 0.9 * OMEGA_SAMPLES) quantile(again, c(0.025, 0.975), type = 6, names = FALSE) else c(NA_real_, NA_real_))
    if (length(again) < OMEGA_SAMPLES) note("boot_dropped", OMEGA_SAMPLES - length(again))
    for (i in seq_len(k)) put("omega_items", items[[i]], loading = o$loadings[[i]])
    for (v in items[o$stuck]) note("omega_stuck", v)
  }
  about_the_items(X)
}

given_twice <- function(data) {
  vars <- opts$variables
  data <- complete_rows(data[vars])
  n <- nrow(data)
  if (n < 4L) fail("too_few_rows")
  for (v in vars) if (is_constant(data[[v]])) fail("constant_column", v)
  X <- as.matrix(data)
  ct <- cor.test(X[, 1L], X[, 2L])
  r <- ct$estimate[[1L]]
  perfect <- 1 - abs(r) < 1e-12
  # What one score can be off by, from the disagreement of the two times (steady shifts count too).
  total <- mean(X)
  people <- 2 * sum((rowMeans(X) - total)^2) / (n - 1)
  time <- n * sum((colMeans(X) - total)^2)
  left <- sum((sweep(sweep(X, 1L, rowMeans(X)), 2L, colMeans(X)) + total)^2) / (n - 1)
  error <- sqrt(max(0, (time - left) / n) + left)
  put("twice", paste(vars, collapse = "|"), n = n, r = r, ci_low = if (perfect) NA_real_ else ct$conf.int[[1L]], ci_high = if (perfect) NA_real_ else ct$conf.int[[2L]],
    p = if (perfect) 0 else ct$p.value, sem = error, smallest_change = qnorm(0.975) * sqrt(2) * error)
  if (people > 0) judge_amounts(X, vars, c("twice_stats", "twice_icc", "twice_gap"))
  if (n < 30L) note("few_twice", 30L)
}
