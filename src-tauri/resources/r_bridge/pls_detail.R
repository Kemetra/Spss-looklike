# Thesis Studio: the details behind a PLS-SEM model. Read by analyze_data.R after pls.R, whose
# pls() gives the solution `s`, the correlations `R`, the parts `m` and the bootstrap samples.
#
# Written from published formulas: SRMR from Hu & Bentler (1998) and Henseler et al. (2014),
# the unweighted least squares discrepancy from Dijkstra & Henseler (2015), NFI from Bentler &
# Bonett (1980), BIC from Sharma et al. (2019), sample size from Kock & Hadaya (2018), and the
# bias-corrected interval from Efron (1987).

SPREAD_BARS <- 24L

# Reliability and AVE of one construct with reflective items.
pls_reliability <- function(R, s, m, l) {
  b <- m$items[[l]]
  p <- length(b)
  w <- s$W[b, l]
  loading <- s$L[b, l]
  Rb <- R[b, b]
  # Dijkstra & Henseler (2015): only what lies outside the diagonals counts.
  ww <- sum(w^2)
  rho_a <- ww^2 * (sum(w * (Rb %*% w)) - ww) / (ww^2 - sum(w^4))
  c(alpha_std = p / (p - 1) * (1 - p / sum(Rb)), rho_a = rho_a,
    rho_c = sum(loading)^2 / (sum(loading)^2 + sum(1 - loading^2)), ave = mean(loading^2))
}

# The three of them that have a bootstrap interval, for all constructs at once: this runs for every sample.
pls_qualities <- function(R, s, m) {
  p <- colSums(m$member)
  L <- s$L * m$member
  part <- colSums(L)^2
  squares <- colSums(L^2)
  rbind(alpha_std = p / (p - 1) * (1 - p / colSums(m$member * (R %*% m$member))),
    rho_c = part / (part + p - squares), ave = squares / p)
}

# How much of each item the other items of its construct repeat. `inside`: the item and construct
# of each number. All constructs are turned over at once, as blocks of one matrix.
pls_item_vif <- function(R, m, inside) {
  alone <- colSums(m$member)[inside[, 2L]] < 2
  whole <- tryCatch(diag(chol2inv(chol(R * tcrossprod(m$member)))), error = function(e) NULL)
  if (!is.null(whole)) return(ifelse(alone, NA_real_, whole[inside[, 1L]]))
  found <- rep(NA_real_, nrow(inside))
  for (l in unique(inside[!alone, 2L])) {
    at <- which(inside[, 2L] == l)
    b <- inside[at, 1L]
    found[at] <- tryCatch(diag(solve(R[b, b], tol = 1e-15)), error = function(e) rep(NA_real_, length(b)))
  }
  found
}

# The interval that allows for samples that lie more to one side of the value.
bias_corrected <- function(x, value) {
  side <- qnorm(mean(x < value) + mean(x == value) / 2)
  if (!is.finite(side)) return(c(NA_real_, NA_real_))
  quantile(x, pnorm(2 * side + qnorm(c(0.025, 0.975))), type = 6, names = FALSE)
}

# `endless`: a value without an end counts among the highest, see htmt_interval().
boot_facts <- function(x, value, endless = FALSE) {
  # A sample can lack a measure, such as a root of a negative number.
  x <- if (endless) x[!is.na(x)] else x[is.finite(x)]
  if (length(x) < 2L) return(list(boot_se = 0))
  ci <- quantile(x, c(0.025, 0.975), type = 6, names = FALSE)
  bc <- bias_corrected(x, value)
  facts <- list(boot_mean = mean(x), bias = mean(x) - value, boot_se = sd(x),
    boot_low = ci[[1L]], boot_high = ci[[2L]], bc_low = bc[[1L]], bc_high = bc[[2L]])
  lapply(facts, finite_or_na)
}

# How far the correlations that a model implies lie from those of the answers: the part that is
# also worked out for samples, SRMR, d_ULS and d_G.
pls_gaps <- function(R, implied) {
  gaps <- (R - implied)[lower.tri(R, diag = TRUE)]
  # The logarithm to the base 10, as SmartPLS prints it; the paper has the natural one.
  d_g <- tryCatch({
    root <- chol(implied)
    half <- backsolve(root, R, transpose = TRUE)
    ratios <- eigen(backsolve(root, t(half), transpose = TRUE), symmetric = TRUE, only.values = TRUE)$values
    if (any(ratios <= 0)) NA_real_ else sum(log10(ratios)^2) / 2
  }, error = function(e) NA_real_)
  c(srmr = sqrt(mean(gaps^2)), d_uls = sum(gaps^2), d_g = d_g)
}

pls_distance <- function(R, implied, n) {
  p <- nrow(R)
  # With fewer people than items the correlations hold no more than some of them, and a logarithm of what
  # is left after rounding would stand here as a large number that says nothing.
  if (min(eigen(R, symmetric = TRUE, only.values = TRUE)$values) < 1e-10) {
    return(replace(c(pls_gaps(R, implied), chi2 = NA_real_, nfi = NA_real_), "d_g", NA_real_))
  }
  size <- function(M) determinant(M, logarithm = TRUE)
  inverse <- tryCatch(solve(implied, tol = 1e-30), error = function(e) NULL)
  whole <- size(R)
  chi2 <- NA_real_
  if (!is.null(inverse) && whole$sign > 0 && size(implied)$sign > 0) {
    chi2 <- (n - 1) * (sum(R * inverse) + size(implied)$modulus[[1L]] - whole$modulus[[1L]] - p)
  }
  none <- -(n - 1) * whole$modulus[[1L]]
  c(pls_gaps(R, implied), chi2 = chi2, nfi = 1 - chi2 / none)
}

# The correlations of the constructs that the arrows alone would give.
pls_implied <- function(s, m) {
  # A product of two constructs has no place among the correlations.
  if (!is.null(s$plain)) s <- s$plain
  C <- s$C
  for (l in m$order) {
    from <- m$causes[[l]]
    if (length(from) == 0L) next
    before <- m$order[seq_len(match(l, m$order) - 1L)]
    C[before, l] <- C[before, from, drop = FALSE] %*% s$B[from, l]
    C[l, before] <- C[before, l]
  }
  # Constructs that nothing leads to keep the correlations they have.
  C
}

# The correlations of the items that a model gives. `C`: those of its constructs.
pls_model_square <- function(R, s, m, C, factors) {
  owner <- max.col(m$member, ties.method = "first")
  loading <- s$L[cbind(seq_along(owner), owner)]
  same <- outer(owner, owner, "==")
  free <- outer(m$lv[owner] %in% m$formative, rep(TRUE, length(owner)))
  S <- outer(loading, loading) * C[owner, owner]
  # Items of a composite keep their own correlations; those of a factor share only the factor.
  own <- if (factors) same & free else same
  S[own] <- R[own]
  diag(S) <- 1
  dimnames(S) <- dimnames(R)
  S
}

pls_fit <- function(R, s, m, n) {
  models <- list(saturated = s$C, estimated = pls_implied(s, m))
  put_fit <- function(table, factors) {
    found <- lapply(models, function(C) pls_distance(R, pls_model_square(R, s, m, C, factors), n))
    for (k in names(found$saturated)) put(table, k, saturated = found$saturated[[k]], estimated = found$estimated[[k]])
  }
  put_fit("pls_fit", FALSE)
  if (any(colSums(m$member)[setdiff(m$lv, m$formative)] > 1)) put_fit("pls_fit_factors", TRUE)
}

# The inverse square root method: how many people a path of this size needs, and how likely this
# number of people was to find it. For a test to both sides, like all the tests of the app; the tables
# of the method itself are for one side.
pls_power <- function(paths, names, n) {
  need <- function(b, alpha, power) ceiling(((qnorm(1 - alpha / 2) + qnorm(power)) / abs(b))^2)
  for (i in seq_along(paths)) {
    b <- paths[[i]]
    chance <- function(alpha) 100 * pnorm(abs(b) * sqrt(n) - qnorm(1 - alpha / 2))
    put("pls_power", names[[i]], b = b, power_05 = chance(0.05), power_01 = chance(0.01),
      need_05_80 = need(b, 0.05, 0.8), need_01_80 = need(b, 0.01, 0.8),
      need_05_90 = need(b, 0.05, 0.9), need_01_90 = need(b, 0.01, 0.9))
  }
  least <- function(alpha, power) (qnorm(1 - alpha / 2) + qnorm(power)) / sqrt(n)
  put("pls_least", "smallest_path", least_05_80 = least(0.05, 0.8), least_01_80 = least(0.01, 0.8),
    least_05_90 = least(0.05, 0.9), least_01_90 = least(0.01, 0.9))
}

# The answers of each item.
pls_item_facts <- function(data) {
  for (v in names(data)) {
    x <- data[[v]]
    put("pls_items_seen", v, mean = mean(x), median = median(x), min = min(x), max = max(x), sd = sd(x),
      skewness = skewness_of(x), kurtosis = kurtosis_of(x))
  }
}

# Bars of equal width for the drawing of where the samples of each path fell.
pls_spread <- function(x, name, table = "pls_spread") {
  ends <- range(x)
  if (diff(ends) < 1e-10) return(invisible())
  step <- diff(ends) / SPREAD_BARS
  bar <- pmin(floor((x - ends[[1L]]) / step) + 1, SPREAD_BARS)
  counts <- tabulate(bar, SPREAD_BARS)
  do.call(put, c(list(table, name, start = ends[[1L]], step = step), setNames(as.list(counts), paste0("bar", seq_len(SPREAD_BARS)))))
}
