# Thesis Studio: everything behind a CFA or CB-SEM model, for the report page only. Read by
# analyze_data.R after sem.R and pls_printout.R, whose put_full(), put_grid() and other helpers it
# uses. The tables named "full/..." are kept apart from the others.
#
# Written from published formulas: errors that do not need normal answers from Huber (1967) and
# White (1980), the scaled chi-square from Yuan & Bentler (2000) in the form of Asparouhov &
# Muthen (2005), measures of fit that follow from it from Brosseau-Liard, Savalei & Li (2012) and
# Brosseau-Liard & Savalei (2014), PGFI from Mulaik et al. (1989), the scores of the axes from
# Thurstone (1935), Bartlett (1937) and ten Berge et al. (1999), and Mardia (1970).

# How much each person pulls at each number, one row for each person. `Y` holds answers with a mean
# of 0 and a variance of 1.
sem_pulls <- function(Y, W, d) {
  Z <- Y %*% W
  sweep((Z %*% d$U) * (Z %*% d$V) - rep(colSums(d$U * (W %*% d$V)), each = nrow(Y)), 2L, d$half, "*")
}

# The curvature of the discrepancy as it is in these answers, by small steps to both sides.
sem_curvature <- function(x, S, a) {
  slope <- function(x) {
    M <- sem_matrices(x, a)
    sem_slope(M, S, chol2inv(chol(M$S)), a$columns)
  }
  # Two sizes of step, and from both what a step of no size would give (Richardson, 1911): the variance of an axis can be
  # so small that one step is already a large part of it.
  near <- function(size) {
    step <- size * pmax(1, abs(x))
    vapply(seq_along(x), function(i) (slope(replace(x, i, x[[i]] + step[[i]])) - slope(replace(x, i, x[[i]] - step[[i]]))) / (2 * step[[i]]), x)
  }
  J <- (4 * near(5e-6) - near(1e-5)) / 3
  (J + t(J)) / 2
}

# The scores of the axes in the units of their first items, as weights of the standardised items.
# `head` holds the standard deviations of those items. The way of ten Berge depends on the units, and
# takes the covariances of the answers: its scores then have the covariances of the axes exactly.
sem_score_weights <- function(M, R, head) {
  M$L <- sweep(M$L, 2L, head, "/")
  M$C <- M$C * tcrossprod(head)
  M$LC <- M$L %*% M$C
  W <- chol2inv(chol(M$S))
  power <- function(A, by) {
    e <- eigen(A, symmetric = TRUE)
    if (min(e$values) < 1e-10) stop("not positive")
    e$vectors %*% (e$values^by * t(e$vectors))
  }
  # These two take a score from the items of its axis, so an axis made of axes has none.
  with_items <- function(way) {
    own <- colSums(M$L != 0) > 0
    out <- matrix(NA_real_, nrow(M$L), ncol(M$L))
    out[, own] <- way(M$L[, own, drop = FALSE], M$C[own, own, drop = FALSE])
    out
  }
  ways <- list(
    thurstone = function() W %*% M$LC,
    bartlett = function() with_items(function(L, C) W %*% L %*% solve(crossprod(L, W %*% L))),
    berge = function() with_items(function(L, C) {
      half <- power(C, 0.5)
      side <- power(R, -0.5)
      G <- side %*% L %*% half
      side %*% G %*% power(crossprod(G), -0.5) %*% half
    })
  )
  Filter(Negate(is.null), lapply(ways, function(way) tryCatch(way(), error = function(e) NULL)))
}

# More people than this make the skewness of all items together slow: it looks at every pair of people.
MOST_PAIRED <- 5000L
# The largest changes to the model that are printed for each kind.
MOST_CHANGES <- 300L

sem_skewness <- function(Z, W) {
  n <- nrow(Z)
  A <- Z %*% W
  parts <- split(seq_len(n), (seq_len(n) - 1L) %/% 500L)
  sum(vapply(parts, function(i) sum(tcrossprod(A[i, , drop = FALSE], Z)^3), 0)) / n^2
}

# The fit in four columns: this model and the one without any relationship, each as it is and scaled
# for answers that are not normal.
sem_fit_printout <- function(chi, chi0, df, df0, free, n, p, gfi, srmr, scale, scale0) {
  size <- n - 1
  over <- function(x, d, c = 1) max(x - c * d, 0)
  cfi <- function(x, x0, c = 1, c0 = 1) {
    room <- max(over(x0, df0, c0), over(x, df, c))
    if (room > 0) 1 - over(x, df, c) / room else 1
  }
  tli <- function(x, x0, c = 1, c0 = 1) 1 - (x - c * df) * df0 / ((x0 - c0 * df0) * df)
  tail <- function(x, d) pchisq(x, d, lower.tail = FALSE)
  row <- function(name, ...) {
    cells <- c(model = NA_real_, model_scaled = NA_real_, none = NA_real_, none_scaled = NA_real_)
    given <- c(...)
    cells[names(given)] <- given
    do.call(put_full, c(list("sem_fit_all", name), as.list(cells)))
  }
  s <- chi / scale
  s0 <- chi0 / scale0
  row("chi2", model = chi, model_scaled = s, none = chi0, none_scaled = s0)
  row("chi2_n", model = chi * n / size, model_scaled = s * n / size, none = chi0 * n / size, none_scaled = s0 * n / size)
  row("unknowns", model = free, model_scaled = free, none = p, none_scaled = p)
  row("n", model = n, model_scaled = n, none = n, none_scaled = n)
  row("df", model = df, model_scaled = df, none = df0, none_scaled = df0)
  row("p", model = tail(chi, df), model_scaled = tail(s, df), none = tail(chi0, df0), none_scaled = tail(s0, df0))
  row("chi2_df", model = chi / df, model_scaled = s / df, none = chi0 / df0, none_scaled = s0 / df0)
  a <- sem_rmsea(chi, df, n)
  b <- if (is.na(scale)) lapply(a, function(x) NA_real_) else sem_rmsea(s, df, n)
  z <- suppressWarnings(sem_rmsea(chi0, df0, n))
  row("rmsea", model = a$rmsea, model_scaled = b$rmsea, none = z$rmsea)
  row("rmsea_low", model = a$low, model_scaled = b$low, none = z$low)
  row("rmsea_high", model = a$high, model_scaled = b$high, none = z$high)
  # The robust ones say what the measure would be in the population, not in this chi-square.
  wide <- if (is.na(scale) || scale <= 0) NA_real_ else sqrt(scale)
  row("rmsea_robust", model_scaled = b$rmsea * wide)
  row("rmsea_robust_low", model_scaled = b$low * wide)
  row("rmsea_robust_high", model_scaled = b$high * wide)
  row("gfi", model = gfi)
  row("agfi", model = 1 - p * (p + 1) / (2 * df) * (1 - gfi))
  row("pgfi", model = 2 * df / (p * (p + 1)) * gfi)
  row("srmr", model = srmr)
  row("nfi", model = 1 - chi / chi0)
  row("tli", model = tli(chi, chi0), model_scaled = tli(s, s0))
  row("tli_robust", model_scaled = tli(chi, chi0, scale, scale0))
  row("cfi", model = cfi(chi, chi0), model_scaled = if (is.na(s)) NA_real_ else cfi(s, s0))
  row("cfi_robust", model_scaled = if (is.na(s)) NA_real_ else cfi(chi, chi0, scale, scale0))
  row("aic", model = chi + 2 * free)
  row("bic", model = chi + free * log(n))
  row("scaling", model_scaled = scale, none_scaled = scale0)
}

# `spread` holds the standard deviations of the items, `d2` how far each person is from the middle,
# and `open` what could be added to the model.
sem_printout <- function(data, X, R, fit, m, a, u, units, spread, d2, chi, chi0, df, open) {
  n <- nrow(X)
  p <- ncol(X)
  keys <- colnames(X)
  M <- fit$M
  z <- sem_standard(M)
  head <- spread[sem_first_items(m)]
  Y <- X * sqrt(n / (n - 1))
  value <- fit$x * units
  by_item <- tcrossprod(spread)
  by_axis <- tcrossprod(head)
  small <- n * p <= MOST_ANSWERS
  square <- p <= MOST_SQUARE
  people <- paste0("row", rownames(X))
  grid <- function(table, A, rows, cols = rows) put_grid(table, A, rows = rows, cols = cols)
  if (!small) put_full("sem_settings", "people_left_out", value = n)

  # Errors that hold for answers that are not normal, and the scale of chi-square that goes with them.
  curve <- tryCatch(solve(sem_curvature(fit$x, R, a)), error = function(e) NULL)
  robust <- rep(NA_real_, length(value))
  scale <- scale0 <- NA_real_
  df0 <- p * (p - 1) / 2
  if (!is.null(curve)) {
    meat <- crossprod(sem_pulls(Y, fit$W, sem_directions(M, a$columns))) / n
    robust <- sqrt(pmax(diag(curve %*% meat %*% curve), 0) / n) * units
    robust[!is.finite(robust) | robust <= 0] <- NA_real_
    whole <- (mean(d2^2) - p) / 2
    if (df > 0) scale <- (whole - sum(curve * meat)) / df
    if (df0 > 0) scale0 <- (whole - sum((colMeans(Y^4) - 1) / 2)) / df0
    if (!is.finite(scale) || scale <= 0) scale <- NA_real_
  }
  names_of <- function(r) {
    i <- u$i[[r]]
    j <- u$j[[r]]
    switch(u$kind[[r]],
      L = paste(m$lv[[j]], keys[[i]], sep = "|"), B = paste(m$lv[[j]], m$lv[[i]], sep = "|"),
      P = paste(unique(m$lv[c(i, j)]), collapse = "|"), T = paste(unique(keys[c(i, j)]), collapse = "|"))
  }
  named <- vapply(seq_along(value), names_of, "")
  list_of <- function(table, rows) for (r in rows) {
    t <- value[[r]] / robust[[r]]
    put_full(table, named[[r]], b = value[[r]], se = robust[[r]], z = t, p = 2 * pnorm(-abs(t)))
  }
  made <- sem_parts(m)
  arrows <- which(u$kind == "B" & !u$i %in% made$part)
  list_of("sem_paths_robust", arrows[order(u$i[arrows], u$j[arrows])])
  for (l in seq_along(m$lv)) for (b in m$items[[l]]) {
    r <- which(u$kind == "L" & u$i == match(b, keys))
    if (length(r) > 0L) list_of("sem_loadings_robust", r)
    else put_full("sem_loadings_robust", paste(m$lv[[l]], b, sep = "|"), b = 1, se = NA_real_, z = NA_real_, p = NA_real_)
  }
  for (i in seq_len(nrow(made))) {
    if (!made$first[[i]]) list_of("sem_loadings_robust", which(u$kind == "B" & u$i == made$part[[i]]))
    else put_full("sem_loadings_robust", paste(m$lv[c(made$of[[i]], made$part[[i]])], collapse = "|"), b = 1, se = NA_real_, z = NA_real_, p = NA_real_)
  }
  list_of("sem_axes_robust", which(u$kind == "P"))
  list_of("sem_errors_robust", which(u$kind == "T"))

  # Reliability from the answers as they are, and from standardised answers.
  for (l in which(lengths(m$items) > 1L)) {
    b <- m$items[[l]]
    at <- match(b, keys)
    of <- function(size) {
      whole <- (M$C[l, l] * sum(M$L[at, l] * size)^2)
      whole / (whole + sum(M$E[at, at] * tcrossprod(size)))
    }
    inside <- length(b) / (length(b) - 1) * (1 - length(b) / sum(R[at, at]))
    put_full("sem_quality_two", m$lv[[l]], alpha = alpha_of(as.matrix(data[b])), alpha_std = inside,
      rho_c = of(spread[at]), rho_c_std = of(1 / sqrt(diag(M$S)[at])))
  }

  grid("sem_axes_covariance", M$C * by_axis, m$lv)
  grid("sem_axes_joined", z$C, m$lv)
  if (small) {
    W <- sem_score_weights(M, R, head)
    for (way in names(W)) grid(paste0("sem_scores_", way), Y %*% W[[way]], people, m$lv)
    grid("sem_answers", as.matrix(data), people, keys)
  }
  describe_columns("sem_items_seen", as.matrix(data))
  if (square) {
    grid("sem_errors_covariance", M$E * by_item, keys)
    grid("sem_items_covariance", R * by_item, keys)
    grid("sem_items_joined", R, keys)
    grid("sem_items_given", M$S * by_item, keys)
    wide <- sqrt(diag(M$S))
    grid("sem_items_given_joined", M$S / tcrossprod(wide), keys)
    grid("sem_left", (R - M$S) * by_item, keys)
    grid("sem_left_joined", R - M$S, keys)
  }

  # Mardia: all items together.
  if (n <= MOST_PAIRED) {
    skew <- sem_skewness(Y, chol2inv(chol(R)))
    free <- p * (p + 1) * (p + 2) / 6
    put_full("sem_mardia", "skewness", size = skew, test = n * skew / 6, df = free, p = pchisq(n * skew / 6, free, lower.tail = FALSE))
  }
  # With what normal answers would give in a sample of this size, not in an endless one.
  sharp <- mean(d2^2) - p * (p + 2) * (n - 1) / (n + 1)
  test <- sharp / sqrt(8 * p * (p + 2) / n)
  put_full("sem_mardia", "kurtosis", size = sharp, test = test, df = NA_real_, p = 2 * pnorm(-abs(test)))

  # Everything that could be added, not only the largest.
  standard <- list(
    L = function(g) g$change * sqrt(diag(M$C))[g$j] / sqrt(diag(M$S))[g$i],
    # Beside an error below zero there is no standardised number, also when both are below zero.
    T = function(g) g$change / suppressWarnings(sqrt(diag(M$E)[g$i]) * sqrt(diag(M$E)[g$j])),
    B = function(g) g$change * sqrt(diag(M$C))[g$j] / sqrt(diag(M$C))[g$i],
    P = function(g) g$change / suppressWarnings(sqrt(diag(M$P)[g$i]) * sqrt(diag(M$P)[g$j]))
  )
  for (table in names(open)) {
    g <- open[[table]]
    if (nrow(g) == 0L) next
    kind <- g$kind[[1L]]
    g <- sem_changes(M, R, fit$W, u, g, n, 0, MOST_CHANGES)
    if (nrow(g) == 0L) next
    rows <- if (kind == "T") paste(keys[g$i], keys[g$j], sep = "|") else if (kind == "P") paste(m$lv[g$i], m$lv[g$j], sep = "|") else paste(m$lv[g$j], if (kind == "L") keys[g$i] else m$lv[g$i], sep = "|")
    grid(table, cbind(g$mi, g$change * sem_units(m, list(u = g), spread), standard[[kind]](g), pchisq(g$mi, 1, lower.tail = FALSE)),
      rows, c("mi", "change", "change_std", "p"))
  }

  if (df > 0) {
    WR <- fit$W %*% R
    gfi <- 1 - sum((WR - diag(p)) * t(WR - diag(p))) / sum(WR * t(WR))
    srmr <- sqrt(mean((R - M$S)[lower.tri(R, diag = TRUE)]^2))
    sem_fit_printout(chi, chi0, df, df0, length(value), n, p, gfi, srmr, scale, scale0)
  }

  # Each unknown with the value that the calculation started from, then the rounds until it stopped.
  start <- if (is.null(fit$start)) sem_start(R, m, a) else fit$start
  kinds <- match(u$kind, c("L", "B", "P", "T"))
  grid("sem_unknowns", cbind(kinds, start * units, value), named, c("matrix", "start", "b"))
  seen <- list()
  none <- as.numeric(determinant(R)$modulus) + p
  if (!is.null(fit$slowly)) {
    put_full("sem_settings", "most_rounds", value = SEM_SLOW_ROUNDS)
    put_full("sem_settings", "rounds", value = fit$slowly)
    return(put_full("sem_settings", "slowly", value = 1))
  }
  sem_fit(R, a, start, track = function(now, part, g) seen[[length(seen) + 1L]] <<- c(part, max(now$f - none, 0), sqrt(sum(now$x^2)), sqrt(sum(g^2))))
  if (length(seen) > 0L) grid("sem_rounds", do.call(rbind, seen), paste0("round", seq_along(seen)), c("step_part", "distance", "size_numbers", "size_slope"))
  put_full("sem_settings", "most_rounds", value = SEM_ROUNDS)
  put_full("sem_settings", "rounds", value = length(seen))
}
