# Thesis Studio: two theories against the same data. Read by analyze_data.R after models.R, and uses
# the helpers of both.
#
# The approximate adjusted fractional Bayes factor of Gu, Mulder and Hoijtink (2018) and Hoijtink, Gu
# and Mulder (2019), written from the published formulas. A theory is a set of equalities E x = 0
# and inequalities R x > 0 on group averages or standardised coefficients x. How well it fits is its
# weight in the approximate posterior N(estimate, V); how much it allows is its weight in a prior
# centred where all its parts are equal, with V widened to a small fraction of the data.

LATTICE <- 100000L
PRIMES <- c(2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47)
SAMPLE_FRACTIONS <- 1:3

# log(exp(a) - exp(b)) for a >= b
log_minus <- function(a, b) a + log1p(-exp(pmin(b - a, 0)))
log_sum <- function(a) max(a) + log(sum(exp(a - max(a))))

# log P(all x > 0) for x ~ N(mean, S). S may be singular, because one part of a theory can follow
# from others. Genz's transformation, with fixed lattice points instead of random draws: the same
# data always give the same number. With one free direction the answer is exact.
log_all_positive <- function(mean, S) {
  if (length(mean) == 0L) return(0)
  size <- sqrt(pmax(diag(S), 0))
  moves <- size > 0
  if (any(mean[!moves] < 0)) return(-Inf)
  if (!any(moves)) return(0)
  # The hardest part first: the later ones then vary less from point to point.
  moves <- which(moves)
  moves <- moves[order(mean[moves] / size[moves])]
  mean <- mean[moves] / size[moves]
  S <- S[moves, moves, drop = FALSE] / tcrossprod(size[moves])
  # x = mean + L z, where each row of L ends in a direction that it adds or shares.
  m <- length(mean)
  L <- matrix(0, m, m)
  new_rows <- integer()
  for (i in seq_len(m)) {
    for (k in seq_along(new_rows)) {
      j <- new_rows[[k]]
      before <- seq_len(k - 1L)
      L[i, k] <- (S[i, j] - sum(L[i, before] * L[j, before])) / L[j, k]
    }
    left <- S[i, i] - sum(L[i, ]^2)
    if (left > 1e-9) {
      new_rows <- c(new_rows, i)
      L[i, length(new_rows)] <- sqrt(left)
    }
  }
  L[abs(L) < 1e-7] <- 0
  r <- length(new_rows)
  last <- max.col(L != 0, ties.method = "last")
  points <- if (r == 1L) 1L else LATTICE
  z <- matrix(0, points, r)
  weight <- numeric(points)
  for (k in seq_len(r)) {
    low <- rep(-Inf, points)
    high <- rep(Inf, points)
    for (i in which(last == k)) {
      edge <- -(mean[[i]] + as.vector(z[, seq_len(k - 1L), drop = FALSE] %*% L[i, seq_len(k - 1L)])) / L[i, k]
      if (L[i, k] > 0) low <- pmax(low, edge) else high <- pmin(high, edge)
    }
    # The lower tail keeps its accuracy, so an interval in the upper one is turned round.
    flip <- low > 0
    from <- ifelse(flip, -high, low)
    to <- ifelse(flip, -low, high)
    empty <- from >= to
    to[empty] <- from[empty]
    log_from <- pnorm(from, log.p = TRUE)
    log_to <- pnorm(to, log.p = TRUE)
    inside <- ifelse(empty, -Inf, log_minus(log_to, log_from))
    weight <- weight + inside
    if (k < r) {
      u <- abs(2 * ((seq_len(points) * sqrt(PRIMES[[k]])) %% 1) - 1)
      at <- ifelse(empty, 0, qnorm(pmin(pmax(log_from, log(u) + inside) + log1p(exp(-abs(log_from - log(u) - inside))), 0), log.p = TRUE))
      at <- pmin(pmax(at, -38), 38)
      z[, k] <- ifelse(flip, -at, at)
    }
  }
  if (all(weight == -Inf)) -Inf else log_sum(weight) - log(points)
}

log_density_at_zero <- function(mean, S) {
  root <- chol(S)
  -length(mean) / 2 * log(2 * pi) - sum(log(diag(root))) - sum(backsolve(root, mean, transpose = TRUE)^2) / 2
}

# The parts of a theory as rows of numbers. Place 1 is the highest and 0 means that the theory does
# not say. `signs` is given for coefficients: 1, -1, 0 for no relationship, 9 for not said.
theory_rows <- function(places, signs, tied_equal) {
  k <- length(places)
  unit <- function(i) replace(numeric(k), i, if (is.null(signs)) 1 else signs[[i]])
  E <- list()
  R <- list()
  if (!is.null(signs)) {
    for (i in seq_len(k)) {
      if (signs[[i]] == 0) E <- c(E, list(replace(numeric(k), i, 1)))
      if (abs(signs[[i]]) == 1) R <- c(R, list(unit(i)))
    }
    places[abs(signs) != 1] <- 0
  }
  steps <- lapply(sort(unique(places[places > 0])), function(p) which(places == p))
  for (s in seq_along(steps)) {
    here <- steps[[s]]
    if (tied_equal) for (i in here[-1L]) E <- c(E, list(unit(here[[1L]]) - unit(i)))
    if (s < length(steps)) {
      below <- steps[[s + 1L]]
      pairs <- if (tied_equal) list(c(here[[1L]], below[[1L]])) else
        unlist(lapply(here, function(i) lapply(below, function(j) c(i, j))), recursive = FALSE)
      for (p in pairs) R <- c(R, list(unit(p[[1L]]) - unit(p[[2L]])))
    }
  }
  as_matrix <- function(rows) matrix(as.numeric(unlist(rows)), ncol = k, byrow = TRUE)
  list(E = as_matrix(E), R = as_matrix(R))
}

# The log weight of a theory under N(mean, V).
log_weight <- function(theory, mean, V) {
  E <- theory$E
  R <- theory$R
  log_equal <- 0
  if (nrow(E) > 0L) {
    e <- as.vector(E %*% mean)
    S <- E %*% V %*% t(E)
    log_equal <- log_density_at_zero(e, S)
    gain <- V %*% t(E) %*% solve(S, tol = 1e-30)
    mean <- mean - as.vector(gain %*% e)
    before <- diag(V)
    V <- V - gain %*% E %*% V
    # What the equalities fix completely has no spread left, only rounding error.
    fixed <- function(row) sum(row * (V %*% row)) < 1e-10 * sum(row^2 * before)
    keep <- !apply(R, 1L, fixed)
    R <- R[keep, , drop = FALSE]
  }
  c(equal = log_equal, order = log_all_positive(as.vector(R %*% mean), R %*% V %*% t(R)))
}

compare_theories <- function(theories, mean, V, prior_V) {
  zero <- numeric(length(mean))
  after <- lapply(theories, log_weight, mean, V)
  before <- lapply(theories, log_weight, zero, prior_V)
  support <- mapply(function(a, b) sum(a) - sum(b), after, before)
  # Everything that neither theory allows. An exact equality has no volume, so it takes nothing away.
  open <- vapply(theories, function(h) nrow(h$E) == 0L, NA)
  covered <- function(weights, m, S) {
    total <- sum(exp(vapply(weights[open], function(w) w[["order"]], 0)))
    if (all(open)) {
      R <- rbind(theories[[1L]]$R, theories[[2L]]$R)
      total <- total - exp(log_all_positive(as.vector(R %*% m), R %*% S %*% t(R)))
    }
    min(max(total, 0), 1)
  }
  outside_after <- 1 - covered(after, mean, V)
  outside_before <- 1 - covered(before, zero, prior_V)
  neither <- if (outside_before > 1e-4) log(outside_after) - log(outside_before) else -Inf
  if (all(c(support, neither) == -Inf)) fail("theories_far")
  all <- c(support, neither)
  list(after = after, before = before, support = support, neither = neither,
    neither_possible = outside_before > 1e-4, outside = c(outside_after, outside_before),
    chance = exp(all - log_sum(all)))
}

# Averages of separate groups. Each keeps its own spread, as in Welch's test.
theory_groups <- function(data) {
  yv <- opts$outcome
  gv <- opts$group
  data <- complete_rows(data[c(yv, gv)])
  y <- data[[yv]]
  if (is_constant(y)) fail("constant_column", yv)
  levels <- sort(unique(data[[gv]]))
  if (length(levels) < 2L) fail("need_two_groups", gv)
  if (length(levels) > 10L) fail("too_many_theory_groups", gv)
  refs <- vapply(levels, function(l) level_ref(gv, l), "")
  gone <- setdiff(opts$targets, format(levels, digits = 15, trim = TRUE, scientific = FALSE))
  gone <- gone[!as.numeric(gone) %in% levels]
  if (length(gone) > 0L) fail("group_missing", level_ref(gv, as.numeric(gone[[1L]])))
  g <- factor(data[[gv]], levels = levels)
  n <- as.numeric(tapply(y, g, length))
  if (any(n < 2)) fail("group_too_small", refs[[which(n < 2)[[1L]]]])
  m <- as.numeric(tapply(y, g, mean))
  s <- as.numeric(tapply(y, g, sd))
  flat <- s <= 1e-10 * max(abs(y))
  if (any(flat)) fail("theory_flat_group", refs[[which(flat)[[1L]]]])
  for (i in seq_along(levels)) {
    put("group_stats", refs[[i]], n = n[[i]], mean = m[[i]], sd = s[[i]], se = s[[i]] / sqrt(n[[i]]))
  }
  if (any(n < 10)) note("theory_small_groups")
  list(mean = m, V = diag(s^2 / n), keys = levels, share = length(levels) * n)
}

# Standardised coefficients of one regression, with standard errors that allow for the spreads
# being estimated too (the delta method, for normal data).
theory_factors <- function(data) {
  yv <- opts$outcome
  xs <- opts$predictors
  data <- complete_rows(data[c(yv, xs)])
  n <- nrow(data)
  if (n < 3L) fail("too_few_rows")
  y <- data[[yv]]
  check_quantity(y, yv)
  X <- do.call(cbind, lapply(xs, function(v) code_column(data[[v]], v)))
  fit <- fit_ols(y, X)
  C <- cor(cbind(X, y))
  p <- ncol(X)
  inside <- seq_len(p)
  b <- fit$b[-1L] * apply(X, 2L, sd) / sd(y)
  r_y <- C[inside, p + 1L]
  left <- (1 - fit$r2) * (n - 1) / fit$df
  B <- tcrossprod(b)
  V <- (left * solve(C[inside, inside], tol = 1e-30) +
    B * (C[inside, inside]^2 / 2 + 0.5 - outer(r_y^2, r_y^2, "+") / 2 - 2 * left)) / n
  se <- sqrt(diag(V))
  for (i in inside) {
    put("theory_factors", colnames(X)[[i]], beta = b[[i]], se = se[[i]],
      ci_low = b[[i]] - qnorm(0.975) * se[[i]], ci_high = b[[i]] + qnorm(0.975) * se[[i]])
  }
  warn_about_overlap(X)
  warn_about_sample(fit)
  use <- match(opts$targets, colnames(X))
  list(mean = unname(b[use]), V = V[use, use, drop = FALSE], keys = opts$targets, share = rep(n, length(use)))
}

theories <- function(data) {
  grouped <- !is.null(opts$group)
  x <- if (grouped) theory_groups(data) else theory_factors(data)
  at <- if (grouped) match(x$keys, as.numeric(opts$targets)) else match(x$keys, opts$targets)
  stated <- function(name, i, none) {
    v <- as.numeric(opts[[paste0(name, i)]])[at]
    replace(v, is.na(v), none)
  }
  both <- lapply(1:2, function(i) {
    h <- theory_rows(stated("places", i, 0), if (!grouped) stated("signs", i, 9), identical(opts[[paste0("tied", i)]], "equal"))
    if (nrow(h$E) + nrow(h$R) == 0L) fail("theory_empty", i)
    h
  })
  written <- lapply(both, function(h) lapply(h, function(m) sort(apply(m, 1L, paste, collapse = " "))))
  if (identical(written[[1L]], written[[2L]])) fail("theories_same")

  parts <- qr(rbind(both[[1L]]$E, both[[1L]]$R, both[[2L]]$E, both[[2L]]$R))$rank
  prior <- function(times) {
    # A fraction cannot be more than all of the data.
    wide <- 1 / sqrt(pmin(times * parts / x$share, 1))
    x$V * tcrossprod(wide)
  }
  res <- compare_theories(both, x$mean, x$V, prior(1))
  bounded <- function(l) exp(min(max(l, -690), 690))
  for (i in 1:2) {
    put("theory_support", paste0("theory", i), chance = 100 * res$chance[[i]],
      fit = exp(sum(res$after[[i]])), complexity = exp(sum(res$before[[i]])), bf_u = bounded(res$support[[i]]))
  }
  if (res$neither_possible) {
    put("theory_support", "neither", chance = 100 * res$chance[[3L]], fit = res$outside[[1L]],
      complexity = res$outside[[2L]], bf_u = bounded(res$neither))
  } else {
    note("theories_cover_all")
  }
  put("theory_ratio", "ratio", first = bounded(res$support[[1L]] - res$support[[2L]]), second = bounded(res$support[[2L]] - res$support[[1L]]))

  # Only an exact equality depends on how wide the prior is.
  if (any(vapply(both, function(h) nrow(h$E) > 0L, NA))) {
    for (times in SAMPLE_FRACTIONS) {
      s <- if (times == 1) res else compare_theories(both, x$mean, x$V, prior(times))
      cells <- list("theory_prior", paste0("fraction", times), first = bounded(s$support[[1L]] - s$support[[2L]]),
        theory1 = 100 * s$chance[[1L]], theory2 = 100 * s$chance[[2L]])
      if (s$neither_possible) cells$neither <- 100 * s$chance[[3L]]
      do.call(put, cells)
    }
  }
}
