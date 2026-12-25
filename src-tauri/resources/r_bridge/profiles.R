# Thesis Studio: groups that are hidden in the answers. Read by analyze_data.R after models.R, and
# uses the helpers of both.
#
# Latent profile analysis: a mixture of normal distributions in which the columns are unrelated
# inside a group and each column has one spread in all groups, fitted by the EM algorithm. The
# comparison with other columns allows for the uncertainty about who belongs where, by the method of
# Bolck, Croon and Hagenaars (2004) with the corrections of Vermunt (2010). The bootstrap test is
# that of McLachlan (1987). Written from the published formulas.

PROFILE_SEED <- 20251225L
MOST_PROFILES <- 6L
# A guideline from simulations, not a law (Nylund, Asparouhov and Muthen, 2007).
ENOUGH_FOR_PROFILES <- 500L
SMALLEST_SHARE <- 0.05

# Densities of each person in each group, as logs, up to the same constant for everyone.
profile_step <- function(X, X2, fit) {
  w <- 1 / fit$v
  n <- nrow(X)
  e <- X %*% (t(fit$m) * w) + rep(log(fit$share) - as.vector(fit$m^2 %*% w) / 2, each = n)
  top <- e[seq_len(n) + n * (max.col(e, ties.method = "first") - 1L)]
  P <- exp(e - top)
  sums <- rowSums(P)
  loglik <- sum(top + log(sums)) - sum(colSums(X2) * w) / 2 - n / 2 * sum(log(2 * pi * fit$v))
  list(P = P / sums, loglik = loglik)
}

profile_update <- function(X, X2, P) {
  size <- colSums(P)
  m <- crossprod(P, X) / size
  list(share = size / nrow(X), m = m, v = colMeans(X2) - as.vector(crossprod(m^2, size)) / nrow(X))
}

profile_run <- function(X, X2, P, steps, tol) {
  loglik <- -Inf
  for (i in seq_len(steps)) {
    fit <- profile_update(X, X2, P)
    # A group that vanished, or that holds one value only, is not a solution.
    if (any(fit$share * nrow(X) < 1) || any(fit$v < 1e-6)) return(NULL)
    now <- profile_step(X, X2, fit)
    P <- now$P
    if (now$loglik - loglik < tol) break
    loglik <- now$loglik
  }
  c(fit, list(P = P, loglik = now$loglik))
}

# The best of many random starts: short runs first, then the most promising to the end.
fit_profiles <- function(X, k, starts = 60L, finish = 12L, steps = 3000L, tol = 1e-9) {
  X2 <- X^2
  n <- nrow(X)
  if (k == 1L) {
    fit <- profile_update(X, X2, matrix(1, n, 1L))
    return(c(fit, profile_step(X, X2, fit), found = 1L))
  }
  tries <- lapply(seq_len(starts), function(i) {
    centres <- X[sample.int(n, k), , drop = FALSE]
    away <- outer(rowSums(X2), rowSums(centres^2), "+") - 2 * tcrossprod(X, centres)
    P <- matrix(0, n, k)
    P[cbind(seq_len(n), max.col(-away, ties.method = "first"))] <- 1
    profile_run(X, X2, P, 15L, 0)
  })
  tries <- tries[!vapply(tries, is.null, NA)]
  if (length(tries) == 0L) return(NULL)
  best <- order(-vapply(tries, `[[`, 0, "loglik"))[seq_len(min(finish, length(tries)))]
  ends <- lapply(tries[best], function(f) profile_run(X, X2, f$P, steps, tol))
  ends <- ends[!vapply(ends, is.null, NA)]
  if (length(ends) == 0L) return(NULL)
  logs <- vapply(ends, `[[`, 0, "loglik")
  c(ends[[which.max(logs)]], found = sum(logs > max(logs) - 1e-3))
}

# 1 when everyone clearly belongs to one group, 0 when nobody does.
profile_entropy <- function(P) {
  if (ncol(P) == 1L) return(NA_real_)
  1 + sum(ifelse(P > 0, P * log(P), 0)) / (nrow(P) * log(ncol(P)))
}

# Is one group more than k - 1 better than chance would make it?
profile_bootstrap <- function(X, smaller, larger, k) {
  samples <- if (nrow(X) > 5000L) 0L else if (nrow(X) > 1500L) 49L else 99L
  if (samples == 0L) return(NULL)
  observed <- 2 * (larger$loglik - smaller$loglik)
  n <- nrow(X)
  gain <- vapply(seq_len(samples), function(i) {
    group <- sample.int(k - 1L, n, replace = TRUE, prob = smaller$share)
    Y <- smaller$m[group, , drop = FALSE] + matrix(rnorm(length(X)), n) * rep(sqrt(smaller$v), each = n)
    a <- fit_profiles(Y, k - 1L, 8L, 2L, 300L, 1e-3)
    b <- fit_profiles(Y, k, 16L, 3L, 300L, 1e-3)
    if (is.null(a) || is.null(b)) NA_real_ else 2 * (b$loglik - a$loglik)
  }, 0)
  gain <- gain[!is.na(gain)]
  list(chi2 = observed, samples = length(gain), p = (1 + sum(gain >= observed)) / (1 + length(gain)))
}

# Averages of another column in each hidden group. Y has a column for each category after the first.
profile_averages <- function(Y, P) {
  k <- ncol(P)
  modal <- max.col(P, ties.method = "first")
  assigned <- matrix(0, nrow(P), k)
  assigned[cbind(seq_len(nrow(P)), modal)] <- 1
  # How often a person of one group is put in another.
  D <- crossprod(P, assigned) / colSums(P)
  if (rcond(D) < 1e-6) return(NULL)
  W <- assigned %*% solve(D)
  size <- colSums(W)
  if (any(size <= 1)) return(NULL)
  m <- crossprod(W, Y) / size
  each <- do.call(cbind, lapply(seq_len(ncol(Y)), function(d) sweep(W * outer(Y[, d], m[, d], "-"), 2L, size, "/")))
  V <- crossprod(each)
  # Every group against the first, for every column of Y.
  C <- kronecker(diag(ncol(Y)), cbind(-1, diag(k - 1L)))
  gap <- as.vector(C %*% as.vector(m))
  chi2 <- tryCatch(sum(gap * solve(C %*% V %*% t(C), gap, tol = 1e-30)), error = function(e) NA_real_)
  list(m = m, se = matrix(sqrt(diag(V)), k), V = V, chi2 = chi2, df = length(gap))
}

profiles <- function(data) {
  vars <- opts$variables
  others <- opts$helpers
  all <- data
  keep <- stats::complete.cases(data[vars])
  data <- complete_rows(data[vars])
  all <- all[keep, , drop = FALSE]
  n <- nrow(data)
  if (n < 50L) fail("too_few_for_profiles")
  for (v in vars) if (is_constant(data[[v]])) fail("constant_column", v)
  if (n < ENOUGH_FOR_PROFILES) note("profiles_small", ENOUGH_FOR_PROFILES)
  raw <- as.matrix(data)
  X <- scale(raw) * sqrt(n / (n - 1))
  units <- n * sum(log(attr(scale(raw), "scaled:scale") * sqrt((n - 1) / n)))
  d <- ncol(X)
  set.seed(PROFILE_SEED)
  wanted <- as.integer(opts$count)
  most <- max(min(MOST_PROFILES, n %/% 25L), wanted)
  fits <- lapply(seq_len(most), function(k) fit_profiles(X, k))
  bic <- rep(Inf, most)
  for (k in seq_len(most)) {
    f <- fits[[k]]
    if (is.null(f)) next
    loglik <- f$loglik - units
    parameters <- (k - 1L) + k * d + d
    bic[[k]] <- parameters * log(n) - 2 * loglik
    members <- tabulate(max.col(f$P, ties.method = "first"), k)
    put("profile_fit", paste0("groups", k), loglik = loglik, parameters = parameters, aic = 2 * parameters - 2 * loglik, bic = bic[[k]],
      sabic = parameters * log((n + 2) / 24) - 2 * loglik, entropy = profile_entropy(f$P), smallest = min(members), smallest_percent = 100 * min(members) / n)
  }
  lowest <- which.min(bic)
  k <- if (length(wanted) > 0L) wanted else lowest
  note("lowest_bic", lowest)
  note("profile_seed", PROFILE_SEED)
  fit <- fits[[k]]
  if (is.null(fit)) fail("profiles_not_found")
  if (k == 1L) return(invisible())
  if (fit$found < 2L) note("profiles_unsure")
  test <- if (!is.null(fits[[k - 1L]])) profile_bootstrap(X, fits[[k - 1L]], fit, k)
  if (!is.null(test)) do.call(put, c(list("profile_test", "one_fewer"), test))

  o <- order(-fit$share)
  P <- fit$P[, o, drop = FALSE]
  modal <- max.col(P, ties.method = "first")
  names <- paste0("group", seq_len(k))
  for (i in seq_len(k)) {
    put("profile_sizes", names[[i]], n = sum(modal == i), percent = 100 * sum(modal == i) / n, estimated_percent = 100 * fit$share[o][[i]],
      certainty = if (any(modal == i)) 100 * mean(P[modal == i, i]) else NA_real_)
  }
  if (min(tabulate(modal, k)) < SMALLEST_SHARE * n) note("profiles_tiny")
  if (profile_entropy(P) < 0.6) note("profiles_blurred")
  centre <- colMeans(raw)
  spread <- apply(raw, 2L, sd)
  in_units <- crossprod(P, raw) / colSums(P)
  row_of <- function(table, v, values) do.call(put, c(list(table, v), setNames(as.list(values), names)))
  for (v in vars) row_of("profile_means", v, in_units[, v])
  for (v in vars) row_of("profile_z", v, (in_units[, v] - centre[[v]]) / spread[[v]])

  tests <- list()
  for (v in others) {
    x <- all[[v]]
    there <- !is.na(x)
    x <- x[there]
    if (length(x) < 20L || is_constant(x)) { note("other_unusable", v); next }
    category <- v %in% opts$categorical
    levels <- if (category) sort(unique(x))
    if (length(levels) > 20L) fail("too_many_groups", v)
    Y <- if (category) vapply(levels[-1L], function(l) as.numeric(x == l), numeric(length(x))) else matrix(x)
    a <- profile_averages(Y, P[there, , drop = FALSE])
    if (is.null(a)) { note("other_unusable", v); next }
    if (category) {
      shares <- cbind(1 - rowSums(a$m), a$m)
      for (l in seq_along(levels)) row_of("profile_shares", level_ref(v, levels[[l]]), 100 * shares[, l])
    } else {
      row_of("profile_others", paste(v, "mean", sep = "|"), a$m[, 1L])
      row_of("profile_others", paste(v, "se", sep = "|"), a$se[, 1L])
    }
    tests[[v]] <- list(chi2 = a$chi2, df = a$df, p = pchisq(a$chi2, a$df, lower.tail = FALSE))
  }
  holm <- p.adjust(vapply(tests, `[[`, 0, "p"), "holm")
  for (v in names(tests)) {
    cells <- tests[[v]]
    if (length(tests) > 1L) cells$p_holm <- holm[[v]]
    do.call(put, c(list("profile_differences", v), cells))
  }
}
