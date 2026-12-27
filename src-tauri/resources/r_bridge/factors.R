# Thesis Studio: which items go together? Exploratory factor analysis, read by analyze_data.R, which
# defines put(), note(), fail() and the other helpers. Works on the correlations of the items.
#
# Written from the published formulas. Principal axis factoring stops as SPSS does, when no
# communality moves by .001 or more, and so does the rotation, so that a thesis can be compared with an
# SPSS table.

PARALLEL_SEED <- 20251225L
PARALLEL_SAMPLES <- 500L
PAF_CHANGE <- 0.001
PAF_STEPS <- 250L
PROMAX_POWER <- 4
VARIMAX_CHANGE <- 1e-4
VARIMAX_ROUNDS <- 500L
MAX_FACTORS <- 15L
# Kaiser called values below this unacceptable.
LOWEST_KMO <- 0.5

eigen_of <- function(R) eigen(R, symmetric = TRUE)

# What each item shares with all the others stands in the diagonal instead of 1.
shared_part <- function(R) {
  diag(R) <- 1 - 1 / diag(chol2inv(chol(R)))
  R
}

# What random answers without any factor would give: the 95th percentile of each eigenvalue
# (Horn 1965; Glorfeld 1995). A factor counts while it is above that. With `shared`, those of the shared
# part of the items follow.
random_eigenvalues <- function(n, k, shared = FALSE) {
  set.seed(PARALLEL_SEED)
  values <- function(R) eigen(R, symmetric = TRUE, only.values = TRUE)$values
  size <- if (shared) 2L * k else k
  draws <- vapply(seq_len(PARALLEL_SAMPLES), function(i) {
    # The cross-products of n random rows, drawn directly, so that many people cost nothing.
    A <- matrix(0, k, k)
    A[lower.tri(A)] <- rnorm(k * (k - 1L) / 2L)
    diag(A) <- sqrt(rchisq(k, n - seq_len(k)))
    R <- cov2cor(tcrossprod(A))
    c(values(R), if (shared) values(shared_part(R)))
  }, numeric(size))
  apply(matrix(draws, nrow = size), 1L, quantile, probs = 0.95, names = FALSE)
}

# How many of the first eigenvalues are above those of random answers.
beyond_chance <- function(found, random) {
  above <- found > random
  if (all(above)) length(found) else which(!above)[[1L]] - 1L
}

# The items stand on at least this many axes; 1 when that cannot be told.
fewest_axes <- function(R, n) {
  k <- ncol(R)
  if (k < 4L || n < k + 2L) return(1L)
  max(1L, beyond_chance(eigen_of(R)$values, random_eigenvalues(n, k)))
}

loadings_of <- function(e, m) {
  L <- sweep(e$vectors[, seq_len(m), drop = FALSE], 2L, sqrt(pmax(e$values[seq_len(m)], 0)), "*")
  # The sign of a factor is arbitrary.
  sweep(L, 2L, ifelse(colSums(L) < 0, -1, 1), "*")
}

# NULL when an item seems to be explained beyond 100%, which means that these factors do not fit.
principal_axis <- function(R, smc, m) {
  h <- smc
  for (i in seq_len(PAF_STEPS)) {
    S <- R
    diag(S) <- h
    L <- loadings_of(eigen_of(S), m)
    now <- rowSums(L^2)
    if (any(now > 1)) return(NULL)
    moved <- max(abs(now - h))
    h <- now
    if (moved < PAF_CHANGE) return(L)
  }
  NULL
}

# Varimax on rows of length one (Kaiser 1958): turn every two axes to their best angle, round after
# round. SPSS stops when a round raises what is maximised by less than .0001, a little before the very
# top, which moves loadings in the third decimal. Found from 17 rotations that SPSS 23 and 27 printed.
varimax_like_spss <- function(L) {
  h <- sqrt(rowSums(L^2))
  L <- L / h
  k <- nrow(L)
  m <- ncol(L)
  simplicity <- function(L) sum(k * colSums(L^4) - colSums(L^2)^2)
  reached <- simplicity(L)
  for (round in seq_len(VARIMAX_ROUNDS)) {
    for (i in seq_len(m - 1L)) for (j in (i + 1L):m) {
      x <- L[, i]
      y <- L[, j]
      u <- x^2 - y^2
      v <- 2 * x * y
      angle <- atan2(2 * (sum(u * v) - sum(u) * sum(v) / k), sum(u^2 - v^2) - (sum(u)^2 - sum(v)^2) / k) / 4
      L[, i] <- x * cos(angle) + y * sin(angle)
      L[, j] <- y * cos(angle) - x * sin(angle)
    }
    now <- simplicity(L)
    if (now - reached < VARIMAX_CHANGE) break
    reached <- now
  }
  L * h
}

# Direct oblimin with delta 0 on rows of length one (Jennrich and Sampson 1966): move every axis towards
# every other one to the best place, round after round, so that items lie on as few axes as possible.
# SPSS stops when a round gains less than .0001 of what there was at the start.
OBLIMIN_CHANGE <- 1e-4
OBLIMIN_ROUNDS <- 500L
oblimin_like_spss <- function(L) {
  h <- sqrt(rowSums(L^2))
  L <- L / h
  m <- ncol(L)
  phi <- diag(m)
  overlap <- function(L) sum(rowSums(L^2)^2 - rowSums(L^4))
  start <- before <- overlap(L)
  for (round in seq_len(OBLIMIN_ROUNDS)) {
    for (p in seq_len(m)) for (q in seq_len(m)[-p]) {
      x <- L[, p]
      y <- L[, q]
      others <- rowSums(L^2) - x^2 - y^2
      # Axis p becomes p + a * q at length one. The overlap is then a polynomial of a, lowest power first.
      size <- c(1, 2 * phi[p, q], 1)
      pair <- c(sum(x^2 * y^2), -2 * sum(x^3 * y), sum(x^4))
      own <- sum(others * x^2)
      value <- c(size[[1L]] * pair[[1L]], size[[2L]] * pair[[1L]] + size[[1L]] * pair[[2L]],
        size[[3L]] * pair[[1L]] + size[[2L]] * pair[[2L]] + size[[1L]] * pair[[3L]], size[[3L]] * pair[[2L]] + size[[2L]] * pair[[3L]], size[[3L]] * pair[[3L]])
      value[1:3] <- value[1:3] + own * size + c(sum(others * y^2), -2 * sum(others * x * y), own)
      flat <- polyroot(value[-1L] * 1:4)
      steps <- Re(flat[abs(Im(flat)) < 1e-7 * (1 + Mod(flat))])
      a <- steps[[which.min(vapply(steps, function(a) sum(value * a^(0:4)), 0))]]
      long <- sqrt(sum(size * a^(0:2)))
      L[, p] <- long * x
      L[, q] <- y - a * x
      phi[p, ] <- phi[, p] <- (phi[p, ] + a * phi[q, ]) / long
      phi[p, p] <- 1
    }
    now <- overlap(L)
    if (abs(before - now) < OBLIMIN_CHANGE * start) break
    before <- now
  }
  list(pattern = L * h, phi = phi)
}

rotate <- function(L, how) {
  m <- ncol(L)
  if (m == 1L || how == "none") return(list(pattern = L, phi = NULL))
  V <- if (how == "oblimin") L else varimax_like_spss(L)
  if (how == "oblimin") {
    turned <- oblimin_like_spss(L)
    pattern <- turned$pattern
    phi <- turned$phi
  } else if (how == "promax") {
    share <- V / sqrt(rowSums(V^2))
    target <- sign(share) * abs(share)^PROMAX_POWER
    Q <- qr.solve(V, target)
    Q <- sweep(Q, 2L, sqrt(colSums(Q^2)), "/")
    inner <- solve(crossprod(Q))
    size <- sqrt(diag(inner))
    pattern <- sweep(V %*% Q, 2L, size, "*")
    phi <- inner / tcrossprod(size)
  } else {
    pattern <- V
    phi <- NULL
  }
  flip <- ifelse(colSums(pattern) < 0, -1, 1)
  pattern <- sweep(pattern, 2L, flip, "*")
  if (!is.null(phi)) phi <- phi * tcrossprod(flip)
  spread <- if (is.null(phi)) colSums(pattern^2) else colSums((pattern %*% phi)^2)
  first <- order(-spread)
  list(pattern = pattern[, first, drop = FALSE], phi = if (is.null(phi)) NULL else phi[first, first, drop = FALSE])
}

find_factors <- function(data) {
  items <- opts$variables
  k <- length(items)
  data <- complete_or_means(data[items])
  n <- nrow(data)
  if (n <= k) fail("fewer_people_than_items", "")
  for (v in items) if (is_constant(data[[v]])) fail("constant_column", v)
  X <- as.matrix(data)
  R <- cor(X)
  e <- eigen_of(R)
  # An item that is the sum of others, or the same as another one.
  if (e$values[[k]] < 1e-8) {
    last <- qr(scale(X), tol = 1e-6)
    fail("repeated_item", items[[last$pivot[[min(last$rank + 1L, k)]]]])
  }
  inverse <- chol2inv(chol(R))
  partial <- -inverse / sqrt(tcrossprod(diag(inverse)))
  diag(partial) <- 0
  between <- R
  diag(between) <- 0
  kmo <- sum(between^2) / (sum(between^2) + sum(partial^2))
  msa <- rowSums(between^2) / (rowSums(between^2) + rowSums(partial^2))
  logdet <- sum(log(e$values))
  chi2 <- -(n - 1 - (2 * k + 5) / 6) * logdet
  df <- k * (k - 1) / 2
  put("kmo", "items_together", kmo = kmo, chi2 = chi2, df = df, p = pchisq(chi2, df, lower.tail = FALSE), n = n)
  if (n < 5 * k || n < 100) note("few_for_factors", max(5 * k, 100))
  if (kmo < LOWEST_KMO) {
    # The items share too little, so factors of them would mean nothing. The table shows where.
    note("kmo_too_low")
    for (i in seq_len(k)) put("factor_items", items[[i]], mean = mean(X[, i]), sd = sd(X[, i]), msa = msa[[i]])
    return(invisible())
  }

  random <- random_eigenvalues(n, k, shared = TRUE)
  parallel <- beyond_chance(e$values, random[seq_len(k)])
  kaiser <- sum(e$values > 1)
  # A solution needs fewer numbers than there are correlations.
  most <- max(1L, sum(vapply(seq_len(k), function(m) (k - m)^2 >= k + m, NA)))
  # One strong thing behind all the items pushes the next axes below chance in the usual count, so axes
  # that are related are missed. The same count on the shared part finds them, but small nuisances too.
  # The truth lies between the two.
  related <- min(most, MAX_FACTORS, beyond_chance(eigen_of(shared_part(R))$values, random[k + seq_len(k)]))
  note("parallel_count", parallel)
  if (related > max(1L, parallel)) note("related_count", related)
  note("kaiser_count", kaiser)
  asked <- opts$count
  by_eigenvalue <- is.null(asked) && identical(opts$rule, "eigenvalue")
  m <- if (is.null(asked)) max(1L, if (by_eigenvalue) kaiser else parallel) else as.integer(asked)
  components <- identical(opts$extraction, "components")
  limit <- min(if (components) k else most, MAX_FACTORS)
  if (m > limit) {
    if (!is.null(asked)) fail("too_many_factors", as.character(limit))
    m <- limit
  }
  smc <- 1 - 1 / diag(inverse)
  L <- if (components) loadings_of(e, m) else principal_axis(R, smc, m)
  if (is.null(L)) fail("factors_do_not_fit", as.character(m))
  if (any(colSums(L^2) < 1e-8)) fail("factors_do_not_fit", as.character(m))
  if (is.null(asked)) note(if (by_eigenvalue) "count_from_eigenvalue" else "count_from_parallel")
  turned <- rotate(L, if (is.null(opts$rotation)) "none" else opts$rotation)
  P <- turned$pattern
  phi <- turned$phi
  S <- if (is.null(phi)) P else P %*% phi
  h <- rowSums(L^2)
  names <- sprintf("factor%d", seq_len(m))

  cells <- function(values) setNames(as.list(values), names)
  for (i in seq_len(k)) {
    put("factor_items", items[[i]], mean = mean(X[, i]), sd = sd(X[, i]), msa = msa[[i]], initial = if (components) 1 else smc[[i]], extraction = h[[i]])
  }
  before <- colSums(L^2)
  after <- colSums(S^2)
  for (i in seq_len(k)) {
    kept <- i <= m
    put("factor_variance", sprintf("factor%d", i),
      eigenvalue = e$values[[i]], eigen_percent = 100 * e$values[[i]] / k, eigen_cum_percent = 100 * sum(e$values[seq_len(i)]) / k,
      random_eigen = random[[i]],
      extracted = if (kept) before[[i]] else NA_real_, extracted_percent = if (kept) 100 * before[[i]] / k else NA_real_,
      extracted_cum_percent = if (kept) 100 * sum(before[seq_len(i)]) / k else NA_real_,
      rotated = if (kept && m > 1L) after[[i]] else NA_real_,
      # Factors that are related share some of what they explain, so their percentages do not add up.
      rotated_percent = if (kept && m > 1L && is.null(phi)) 100 * after[[i]] / k else NA_real_
    )
  }
  # Items under the factor they belong to, the strongest first.
  home <- max.col(abs(P), ties.method = "first")
  strongest <- abs(P[cbind(seq_len(k), home)])
  for (i in order(home, -strongest)) {
    do.call(put, c(list("factor_loadings", items[[i]]), cells(P[i, ]), list(extraction = h[[i]])))
  }
  if (!is.null(phi)) {
    for (i in order(home, -strongest)) do.call(put, c(list("factor_structure", items[[i]]), cells(S[i, ])))
    for (j in seq_len(m)) do.call(put, c(list("factor_correlations", names[[j]]), cells(phi[j, ])))
  }
  off <- R - tcrossprod(P %*% (if (is.null(phi)) diag(m) else phi), P)
  note("large_residuals", round(100 * mean(abs(off[lower.tri(off)]) > 0.05)))
}
